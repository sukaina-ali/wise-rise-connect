export function IncomingCall({ onAccept, onDecline }: { onAccept: () => void; onDecline: () => void }) {
  return (
    <div className="call-screen" role="dialog" aria-modal="true" aria-label="Incoming call from Wise and Rise School">
      <div className="call-kind">Incoming call</div>
      <div className="call-logo" aria-hidden="true">WR</div>
      <div className="call-name">Wise and Rise School</div>
      <div className="call-line">In-app call</div>
      <div className="call-actions">
        <button type="button" className="call-decline" onClick={onDecline}>Decline</button>
        <button type="button" className="call-accept" onClick={onAccept} autoFocus>Accept</button>
      </div>
    </div>
  )
}
