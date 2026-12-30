import Bar from './Bar'

/** What a page shows before its data arrives, or instead of it. */
export default function Boot({ api, nav, error, title, loading }) {
  return <main className="ops ops-boot"><Bar nav={nav} />
    {error ? <div role="alert"><h1>{title}</h1><p>{error}</p><p>Start the backend at {api}, then reload this page.</p></div>
      : <p role="status">{loading}</p>}
  </main>
}
