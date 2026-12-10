```js
// next.config.mjs
import { withRelate } from "@relate/contrib-nextjs";
export default withRelate({ /* your config */ }, { navigation: "client-routing" });
```

```tsx
"use client";
import { useQuery } from "@relate/contrib-nextjs/client";

const { status, rows } = useQuery("site", "MATCH (n:Page) RETURN count(n) AS c");
```
