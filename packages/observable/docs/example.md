```js
// docs/data/relate.wasm.js: a data loader that places the relate-wasm binary
import { engine } from "@relate/contrib-observable/loader";
await engine();
```

```js
// docs/data/relate-worker.js.js: and one that places the worker
import { worker } from "@relate/contrib-observable/loader";
await worker();
```
