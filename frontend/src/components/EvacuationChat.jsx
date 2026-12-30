import { useRef, useState } from 'react'

const EXAMPLE = 'I’m at 39.76, -121.62. Two of us, one car, no pets. My mother has asthma.'

// The assistant plans through the same POST /plan the map uses, so a route it
// describes is a route the router actually produced. When it returns one, it is
// handed up so the map draws exactly what is being talked about.
export default function EvacuationChat({ api, mode = 'demo', onPlan }) {
  const [messages, setMessages] = useState([])
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(null)
  const log = useRef(null)

  async function ask(text) {
    if (!text || pending) return
    // The whole conversation goes up each turn; the API is stateless.
    const next = [...messages, { role: 'user', content: text }]
    setMessages(next)
    setDraft('')
    setError(null)
    setPending(true)
    try {
      const response = await fetch(`${api}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next, mode }),
      })
      const body = await response.json()
      if (!response.ok) throw new Error(body.detail ?? `Chat failed (${response.status}).`)
      setMessages([...next, { role: 'assistant', content: body.reply }])
      if (body.plan) onPlan?.(body.plan)
    } catch (failure) {
      // The user's turn stays in the log; retrying resends it rather than
      // silently dropping what they typed.
      setError(failure.message)
    } finally {
      setPending(false)
      requestAnimationFrame(() => log.current?.scrollTo(0, log.current.scrollHeight))
    }
  }

  const started = messages.length > 0 || pending

  return <section className="ops-panel ops-chat" aria-labelledby="chat-title">
    <h2 id="chat-title">Where are you, and who is with you?</h2>

    {!started && <p className="ops-hint">
      Say it in your own words. The assistant uses the same route planner as the
      map, so it cannot make up a road or a travel time.
    </p>}

    {started && <div className="ops-chat-log" role="log" aria-label="Conversation"
      aria-live="polite" tabIndex={0} ref={log}>
      {messages.map((item, index) => <p className={`is-${item.role}`} key={index}>
        <span className="sr-only">{item.role === 'user' ? 'You: ' : 'Assistant: '}</span>{item.content}
      </p>)}
      {pending && <p className="is-assistant is-pending" role="status">Planning a route…</p>}
    </div>}

    {error && <p className="ops-invalid" role="alert">{error}</p>}

    <form onSubmit={event => { event.preventDefault(); ask(draft.trim()) }}>
      <label className="sr-only" htmlFor="chat-input">Message the evacuation assistant</label>
      <textarea id="chat-input" value={draft} rows={3} maxLength={4000} disabled={pending}
        placeholder="I’m at 39.76, -121.62 with two people and a dog."
        onChange={event => setDraft(event.target.value)}
        onKeyDown={event => {
          // Enter sends, Shift+Enter is a newline: this is a chat box, not a form field.
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            ask(draft.trim())
          }
        }} />
      <button type="submit" className="ops-primary" disabled={pending || !draft.trim()}>
        {pending ? 'Planning…' : 'Plan my route'}
      </button>
    </form>

    {!started && <button type="button" className="ops-example"
      onClick={() => ask(EXAMPLE)}><strong>Try this example</strong>{EXAMPLE}</button>}

    <p className="ops-hint">
      This is AI working from practice data, not an official source. Messages are
      sent to Anthropic to write the reply. If you are in danger, call 911 and
      follow official orders.
    </p>
  </section>
}
