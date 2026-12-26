import './localRoom.css'
import { useSimpleStore } from '@hexafield/simple-store/react'
import { cameraDefaults, clearLocalRoom, LocalRoomState, openLocalRoom } from '../scene/splats/localRoomState'

const controls = [
  ['scale', 'Scale', 5, 0.05],
  ['yaw', 'Turn', 180, 1],
  ['x', 'Across', 10, 0.05],
  ['y', 'Height', 10, 0.05],
  ['z', 'Depth', 10, 0.05]
] as const

/** Choose a trained local 3D Gaussian scene for this visit. */
export function LocalRoomPicker() {
  const [state] = useSimpleStore(LocalRoomState)
  const { loading, data, error } = state

  return (
    <div className="local-room">
      <label>
        <strong>Gaussian scene</strong>
        <small>
          Open a trained .splat or .ply on this device. The scene clears when you leave Studio or reload. Up
          to 500,000 points and 128 MiB.
        </small>
        <input
          type="file"
          accept=".splat,.ply"
          aria-label="Open Gaussian scene"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void openLocalRoom(file)
          }}
        />
      </label>
      {error && <span role="alert">{error}</span>}
      <span aria-live="polite">
        {loading
          ? 'Reading scene…'
          : data
            ? data.count.toLocaleString() + ' Gaussians · visual backdrop only'
            : ''}
      </span>
      {data && (
        <details>
          <summary>Position scene</summary>
          <label className="scene-setting">
            Up axis
            <select
              value={state.up}
              onChange={(event) => {
                const up = event.currentTarget.value as typeof state.up
                LocalRoomState.set((previous) => ({ ...previous, up }))
              }}
            >
              <option value="y">Y up</option>
              <option value="z">Z up</option>
              <option value="-y">Y down</option>
            </select>
          </label>
          {controls.map(([key, label, limit, step]) => (
            <label key={key} className="scene-setting">
              {label}
              <input
                type="range"
                min={-limit}
                max={limit}
                step={step}
                value={state[key]}
                aria-label={label + ' scene'}
                onChange={(event) => {
                  const value = event.currentTarget.valueAsNumber
                  LocalRoomState.set((previous) => ({
                    ...previous,
                    [key]: value
                  }))
                }}
              />
              <span>
                {key === 'scale'
                  ? (2 ** state.scale).toFixed(2) + '×'
                  : key === 'yaw'
                    ? state.yaw + '°'
                    : state[key].toFixed(2) + ' m'}
              </span>
            </label>
          ))}
          <button
            type="button"
            onClick={() =>
              LocalRoomState.set((previous) => ({
                ...previous,
                ...cameraDefaults
              }))
            }
          >
            Reset position
          </button>
        </details>
      )}
      {(loading || data || error) && (
        <button type="button" onClick={clearLocalRoom}>
          {data ? 'Remove scene' : loading ? 'Cancel' : 'Dismiss'}
        </button>
      )}
    </div>
  )
}
