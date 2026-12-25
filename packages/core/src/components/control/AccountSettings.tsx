import { useCallback, useState, useSyncExternalStore } from "react";
import { UserRound } from "lucide-react";

import { portalAccountSession } from "../../services/account/portalAccountSession";
import {
  openPortalApprovalPage,
  PORTAL_ORIGIN,
} from "../../services/account/portalDeviceAuth";
import { openInAppBrowser } from "../../utils/inAppBrowser";

/**
 * The Portal's account settings, whose General tab deletes the account and its data. The apps let
 * people sign in to an account they can create on the Portal, so they link here (App Store
 * guideline 5.1.1(v), Google Play's account deletion rule). In the phone apps the page opens in
 * the in-app browser.
 */
export const ACCOUNT_DELETION_URL = `${PORTAL_ORIGIN}/user-settings`;

export function AccountSettings({ isXR }: { isXR: boolean }) {
  const account = useSyncExternalStore(
    portalAccountSession.subscribe,
    portalAccountSession.getSnapshot,
    portalAccountSession.getSnapshot,
  );
  const [openError, setOpenError] = useState<string | null>(null);
  const [deletionPageFailed, setDeletionPageFailed] = useState(false);

  const openApproval = useCallback(async () => {
    if (!account.devicePrompt) return;
    setOpenError(null);
    try {
      await openPortalApprovalPage(
        account.devicePrompt.verificationUriComplete,
      );
    } catch (error) {
      setOpenError(
        error instanceof Error
          ? error.message
          : "Could not open the Portal sign-in page.",
      );
    }
  }, [account.devicePrompt]);

  const headerStyle: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: "0.4rem",
    margin: "0.5rem 0 0.6rem",
    fontSize: "0.72rem",
    fontWeight: 700,
    letterSpacing: "0.12em",
    textTransform: "uppercase",
    color: "var(--muted-foreground)",
  };
  const quietButtonStyle: React.CSSProperties = {
    boxSizing: "border-box",
    width: "fit-content",
    minHeight: "2.75rem",
    padding: "0.55rem 0.7rem",
    border: "0.0625rem solid var(--border)",
    borderRadius: "var(--radius-md)",
    background: "transparent",
    color: "var(--card-foreground)",
    fontSize: "0.82rem",
    cursor: "pointer",
  };
  const primaryButtonStyle: React.CSSProperties = {
    width: "fit-content",
    minHeight: "2.75rem",
    padding: "0.55rem 0.8rem",
    border: "0.0625rem solid var(--primary)",
    borderRadius: "var(--radius-md)",
    background: "var(--primary)",
    color: "var(--primary-foreground)",
    fontSize: "0.82rem",
    fontWeight: 600,
    cursor: "pointer",
  };

  return (
    <section aria-label="Companion account" style={{ marginBottom: "1rem" }}>
      <h3 style={headerStyle}>
        <UserRound size={13} aria-hidden />
        Companion account
      </h3>
      <div
        style={{
          display: "grid",
          gap: "0.65rem",
          padding: "0.8rem",
          borderRadius: "var(--radius-md)",
          border: "0.0625rem solid var(--border)",
          background: "color-mix(in srgb, var(--popover) 75%, transparent)",
        }}
      >
        {account.status === "signedIn" && account.profile ? (
          <>
            <div role="status">
              <div
                style={{
                  fontSize: "0.9rem",
                  fontWeight: 600,
                  color: "var(--card-foreground)",
                }}
              >
                {account.profile.name ||
                  account.profile.email ||
                  "Companion Intelligence account"}
              </div>
              {account.profile.email && account.profile.name && (
                <div
                  style={{
                    fontSize: "0.78rem",
                    color: "var(--muted-foreground)",
                  }}
                >
                  {account.profile.email}
                </div>
              )}
              <div
                style={{
                  marginTop: "0.25rem",
                  fontSize: "0.75rem",
                  color: "var(--muted-foreground)",
                }}
              >
                {account.renews
                  ? "Signed in for this app session, renewed while the app is open."
                  : "Signed in for this app session."}
              </div>
              {account.message && (
                <div
                  style={{
                    marginTop: "0.25rem",
                    fontSize: "0.75rem",
                    color: "var(--muted-foreground)",
                  }}
                >
                  {account.message}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => portalAccountSession.signOut()}
              style={quietButtonStyle}
            >
              Sign out
            </button>
            <div>
              <a
                href={ACCOUNT_DELETION_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => {
                  setDeletionPageFailed(false);
                  openInAppBrowser(event, () => setDeletionPageFailed(true));
                }}
                style={{
                  ...quietButtonStyle,
                  display: "inline-flex",
                  alignItems: "center",
                  textDecoration: "none",
                }}
              >
                Delete account
              </a>
              <div
                style={{
                  marginTop: "0.35rem",
                  fontSize: "0.75rem",
                  color: "var(--muted-foreground)",
                }}
              >
                Opens your account settings on the Portal, where you can delete the account and
                its data.
              </div>
              {deletionPageFailed && (
                <div
                  role="alert"
                  style={{ fontSize: "0.75rem", color: "var(--destructive)" }}
                >
                  Could not open the page. Visit hub.ci.computer/user-settings in a browser.
                </div>
              )}
            </div>
          </>
        ) : account.status === "pending" && account.devicePrompt ? (
          <>
            <div role="status" aria-live="polite">
              <div
                style={{
                  fontSize: "0.78rem",
                  color: "var(--muted-foreground)",
                }}
              >
                {account.message || "Waiting for approval in the Portal."}
              </div>
              <div
                aria-label="Sign-in code"
                style={{
                  margin: "0.45rem 0",
                  fontSize: isXR ? "1.4rem" : "1.25rem",
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                  fontWeight: 700,
                  letterSpacing: "0.16em",
                  color: "var(--card-foreground)",
                }}
              >
                {account.devicePrompt.userCode.length === 8
                  ? `${account.devicePrompt.userCode.slice(0, 4)}-${account.devicePrompt.userCode.slice(4)}`
                  : account.devicePrompt.userCode}
              </div>
              <div
                style={{
                  fontSize: "0.75rem",
                  color: "var(--muted-foreground)",
                }}
              >
                This code expires in{" "}
                {Math.ceil(account.devicePrompt.expiresIn / 60)} minutes. Check
                the app name before approving.
              </div>
              <div
                style={{
                  marginTop: "0.25rem",
                  fontSize: "0.75rem",
                  color: "var(--muted-foreground)",
                }}
              >
                If the sign-in page does not open, visit{" "}
                <a
                  href={
                    account.devicePrompt.verificationUri ||
                    `${PORTAL_ORIGIN}/device`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: "var(--primary)" }}
                >
                  hub.ci.computer/device
                </a>{" "}
                and enter the code.
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "0.55rem" }}>
              <button
                type="button"
                onClick={() => void openApproval()}
                style={primaryButtonStyle}
              >
                Open sign-in page
              </button>
              <button
                type="button"
                onClick={() => portalAccountSession.cancel()}
                style={quietButtonStyle}
              >
                Cancel
              </button>
            </div>
            {openError && (
              <div
                role="alert"
                style={{ fontSize: "0.75rem", color: "var(--destructive)" }}
              >
                {openError}
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <div
                style={{
                  fontSize: "0.82rem",
                  color: "var(--muted-foreground)",
                }}
              >
                {account.message ||
                  "Sign in with your Companion Intelligence account."}
              </div>
              <div
                style={{
                  marginTop: "0.2rem",
                  fontSize: "0.75rem",
                  color: "var(--muted-foreground)",
                }}
              >
                Optional: chat, reports and settings work without an account.
              </div>
              {account.status === "expired" && account.profile?.email && (
                <div
                  style={{
                    marginTop: "0.2rem",
                    fontSize: "0.75rem",
                    color: "var(--muted-foreground)",
                  }}
                >
                  Previous account: {account.profile.email}
                </div>
              )}
            </div>
            <button
              type="button"
              // Off by `disabled` it would drop the focus it was pressed with.
              aria-disabled={account.status === "starting"}
              onClick={() => {
                if (account.status === "starting") return;
                setOpenError(null);
                void portalAccountSession.signIn();
              }}
              style={{
                ...primaryButtonStyle,
                cursor: account.status === "starting" ? "wait" : "pointer",
                opacity: account.status === "starting" ? 0.65 : 1,
              }}
            >
              {account.status === "starting"
                ? "Requesting code…"
                : account.status === "expired"
                  ? "Sign in again"
                  : "Sign in"}
            </button>
            {account.status === "starting" && (
              <button
                type="button"
                onClick={() => portalAccountSession.cancel()}
                style={quietButtonStyle}
              >
                Cancel
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
}
