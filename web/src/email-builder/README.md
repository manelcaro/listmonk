# listmonk visual email editor

This is listmonk's customized EmailBuilder.js editor. It is part of the React
frontend in `web/` and is built with the rest of the app by `npm run build`.

`EmailBuilder.jsx` is the component that the campaign content tab and the
visual template editor mount. It takes the stored `body_source` document and
reports the new document and the rendered HTML `body` on every change.
