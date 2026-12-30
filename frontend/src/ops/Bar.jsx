export default function Bar({ nav, notice }) {
  return <header className="ops-bar"><b className="ops-brand">ignis</b>{nav}{notice && <p className="ops-notice">{notice}</p>}</header>
}
