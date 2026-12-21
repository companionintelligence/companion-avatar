# Run with PowerShell 7. Provider values are the exact strings from Partner Center / Product identity.
[CmdletBinding()]
param(
    [string]$Name = $env:MSIX_PACKAGE_NAME,
    [string]$Publisher = $env:MSIX_PUBLISHER,
    [string]$PublisherDisplayName = $env:MSIX_PUBLISHER_DISPLAY_NAME,
    [string]$DisplayName = $(if ($env:MSIX_DISPLAY_NAME) { $env:MSIX_DISPLAY_NAME } else { 'Companion Avatar' }),
    [string]$MakeAppx,
    [switch]$ManifestOnly
)
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if (($Name + $Publisher + $PublisherDisplayName + $DisplayName) -match '[\r\n\x00-\x1f]') {
    throw 'Unexpected control character in Microsoft Store identity.'
}
if ($Name -cnotmatch '^[A-Za-z0-9.-]{3,50}$') { throw 'Set MSIX_PACKAGE_NAME to Package/Identity/Name from Partner Center.' }
if ($Publisher -notmatch '^CN=\S[^\r\n]*$') { throw 'Set MSIX_PUBLISHER to Package/Identity/Publisher from Partner Center.' }
if ([string]::IsNullOrWhiteSpace($PublisherDisplayName)) { throw 'Set MSIX_PUBLISHER_DISPLAY_NAME from Partner Center.' }
if ([string]::IsNullOrWhiteSpace($DisplayName)) { throw 'Display name must match the reserved product name.' }
$desktop = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$version = (Get-Content -LiteralPath "$desktop/src-tauri/tauri.conf.json" -Raw | ConvertFrom-Json).version
if ($version -notmatch '^[1-9]\d*\.\d+\.\d+$' -or (($version.Split('.') | ForEach-Object {[int]$_}) | Where-Object {$_ -gt 65535})) {
    throw 'Stage the desktop store version before packaging.'
}
# The fourth version component is reserved for the Microsoft Store.
$msixVersion = "$version.0"
$exe = 'avatar-companion-desktop.exe'
[xml]$manifest = @"
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
 xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
 xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
 IgnorableNamespaces="uap rescap">
 <Identity Name="placeholder" Publisher="placeholder" Version="$msixVersion" ProcessorArchitecture="x64" />
 <Properties>
  <DisplayName>placeholder</DisplayName>
  <PublisherDisplayName>placeholder</PublisherDisplayName>
  <Logo>Assets\StoreLogo.png</Logo>
 </Properties>
 <Dependencies>
  <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19041.0" MaxVersionTested="10.0.26100.0" />
 </Dependencies>
 <Resources><Resource Language="en-US" /></Resources>
 <Applications>
  <Application Id="CompanionAvatar" Executable="$exe" EntryPoint="Windows.FullTrustApplication">
   <uap:VisualElements DisplayName="placeholder" Description="Talk to a 3D companion using voice or text"
      Square150x150Logo="Assets\Square150x150Logo.png" Square44x44Logo="Assets\Square44x44Logo.png" BackgroundColor="transparent" />
  </Application>
 </Applications>
 <Capabilities>
  <rescap:Capability Name="runFullTrust" />
  <DeviceCapability Name="microphone" />
 </Capabilities>
</Package>
"@
$manifest.Package.Identity.SetAttribute('Name', $Name)
$manifest.Package.Identity.SetAttribute('Publisher', $Publisher)
$manifest.Package.Properties.DisplayName = $DisplayName
$manifest.Package.Properties.PublisherDisplayName = $PublisherDisplayName
$manifest.Package.Applications.Application.VisualElements.SetAttribute('DisplayName', $DisplayName)
if ($env:STORE_VERSION -and $env:STORE_VERSION -cne $version) { throw 'Store version does not match desktop.' }
if ($ManifestOnly) { $manifest.OuterXml; return }

if (-not $IsWindows -or [System.Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() -ne 'X64') {
    throw 'MSIX packaging needs a Windows x64 host with the Windows SDK.'
}
if (-not $MakeAppx) {
    $kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10/bin'
    $MakeAppx = Get-ChildItem -Path "$kits/10.*/x64/makeappx.exe" -File |
        Sort-Object { [version]$_.Directory.Parent.Name } -Descending |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $MakeAppx -or -not (Test-Path -LiteralPath $MakeAppx -PathType Leaf)) { throw 'A Windows SDK with x64 MakeAppx.exe is required.' }
$target = Join-Path $desktop 'src-tauri/target'
$work = Join-Path $target ('msix-stage-' + [guid]::NewGuid().ToString('N'))
$stage = Join-Path $work 'package'
$icons = Join-Path $work 'icons'
$output = Join-Path $target "msix/Companion-Avatar-$msixVersion-x64.msix"
if (Test-Path -LiteralPath $output) { throw "Archive the prior MSIX or use a clean checkout first." }
function Check-Exit([string]$step) { if ($LASTEXITCODE -ne 0) { throw "$step failed ($LASTEXITCODE)" } }
Push-Location -LiteralPath $desktop
try {
    New-Item -ItemType Directory -Path "$stage/Assets", (Split-Path $output) -Force | Out-Null
    $manifest.Save("$stage/AppxManifest.xml")
    $env:VITE_XR_PACKAGE = 'desktop'
    pnpm --filter '@ci-avatar/web' build
    Check-Exit 'Web build'
    pnpm run notices
    Check-Exit 'Notices'
    node scripts/store-payload.mjs
    Check-Exit 'Desktop payload check'
    pnpm exec tauri icon app-icon.png --output $icons
    Check-Exit 'Tauri icons'
    foreach ($icon in @('Square44x44Logo.png','Square150x150Logo.png','StoreLogo.png')) {
        Copy-Item -LiteralPath "$icons/$icon" -Destination "$stage/Assets/"
    }
    # Build a single embedded Tauri executable, without the MSI or NSIS wrapper.
    $override = Join-Path $work 'tauri.msix.conf.json'
    Set-Content -LiteralPath $override -Value '{"build":{"beforeBuildCommand":""}}' -Encoding utf8NoBOM
    pnpm exec tauri build --ci --no-bundle --config $override --target x86_64-pc-windows-msvc
    Check-Exit 'Tauri x64'
    Copy-Item -LiteralPath "$target/x86_64-pc-windows-msvc/release/$exe" -Destination "$stage/$exe"
    foreach ($notice in @('LICENSE.txt','THIRD-PARTY-NOTICES.txt')) {
        Copy-Item -LiteralPath "$desktop/src-tauri/notices/$notice" -Destination "$stage/$notice"
    }
    node scripts/check-desktop-package.mjs msix $stage
    Check-Exit 'MSIX architecture, logos and credits'
    & $MakeAppx pack /d $stage /p "$work/candidate.msix" /o
    Check-Exit 'MakeAppx pack'
    & $MakeAppx unpack /p "$work/candidate.msix" /d "$work/verify" /o
    Check-Exit 'MakeAppx unpack'
    foreach ($entry in (Get-ChildItem -LiteralPath $stage -Recurse -File)) {
        $relative = [IO.Path]::GetRelativePath($stage, $entry.FullName)
        if ((Get-FileHash -LiteralPath $entry.FullName).Hash -ne (Get-FileHash -LiteralPath "$work/verify/$relative").Hash) {
            throw "MSIX round trip failed for $relative"
        }
    }
    Move-Item -LiteralPath "$work/candidate.msix" -Destination $output
    Get-FileHash -LiteralPath $output
    Write-Host 'Unsigned store package staged. No upload or signing performed.'
} finally {
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    Pop-Location
}
