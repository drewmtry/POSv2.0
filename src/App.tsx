import './App.css'

function App() {
  return (
    <main className="app-shell">
      <section className="hero-card">
        <p className="eyebrow">Restaurant POS starter</p>
        <h1>POS v2.0</h1>
        <p className="intro">
          A lightweight Vite + React + TypeScript foundation for menus, orders,
          and checkout flows.
        </p>
      </section>

      <section className="panel-grid" aria-label="Starter modules">
        <article className="panel">
          <h2>Today&apos;s snapshot</h2>
          <ul>
            <li>Open tickets: 12</li>
            <li>Tables seated: 8</li>
            <li>Pending pickups: 3</li>
          </ul>
        </article>

        <article className="panel">
          <h2>Build next</h2>
          <ul>
            <li>Menu management</li>
            <li>Order routing</li>
            <li>Payments and receipts</li>
          </ul>
        </article>

        <article className="panel">
          <h2>Developer notes</h2>
          <p>
            Start the app with <code>npm run dev</code> and extend{' '}
            <code>src/App.tsx</code> as features are added.
          </p>
        </article>
      </section>
    </main>
  )
}

export default App
