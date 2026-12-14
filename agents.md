1. Don't write comments in code.
1. Don't write documentation unless explicitly asked to.
1. Commit as you work. Push when you finish the task.

Use TypeScript and functional React components for this client-only SPA. Keep application data in Immutable.js. App is the only stateful component and owns all mutable state. Tests may use mutation.

Keep models in src/models pure and independent of React, browser events, and UI concerns. Keep src/view a pure projection of data into UI. Views may use models and bind supplied controller handlers directly to events. Never invoke controllers during rendering or wrap them in view callbacks. Put side effects, event interpretation and state transitions in src/controllers.

Use standard Ergogen configuration and the stock engine. Persist designs only through explicit config file upload and download. Keep every stable example covered by tests. Run npm test and npm run build before pushing. Cyclomatic complexity above 7 warns and above 12 fails the build.

Never use popups, modal overlays, dialogs, or browser alert, confirm, and prompt calls. Keep brief confirmations inline in the existing layout. Give other popup-style interactions a dedicated screen with a URL and History API navigation. Support Back and Forward, preserve in-session editor work, and keep design data out of history and URLs. Start new visits on Home, with Empty YAML Configuration separate from example boards.

Give every interactive control a descriptive native tooltip. Include applicable keyboard bindings in the tooltip and keep it in sync when bindings change.
