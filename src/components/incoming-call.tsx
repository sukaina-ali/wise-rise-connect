type Props = { from?: string; line?: string; note?: string; small?: boolean; onAccept: () => void; onDecline: () => void }

export function IncomingCall({ from = 'Wise and Rise School', line = 'In-app call', note, small = false, onAccept, onDecline }: Props) {
  return (
    <div className={small ? 'live-card' : 'call-screen'} role="dialog" aria-modal={!small} aria-label={`Incoming call from ${from}`}>
      <div className="call-kind">Incoming call</div>
      {!small && <div className="call-logo" aria-hidden="true">WR</div>}
      <div className="call-name">{from}</div>
      <div className="call-line">{line}</div>
      {note && <p className="live-note" role="alert">{note}</p>}
      <div className="call-actions">
        <button type="button" className="call-decline" onClick={onDecline}>Decline</button>
        <button type="button" className="call-accept" onClick={onAccept} autoFocus={!small}>Accept</button>
      </div>
    </div>
  )
}
