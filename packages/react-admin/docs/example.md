```ts
import { createClient } from "@relate/contrib-web";
import { createDataProvider, type Schema } from "@relate/contrib-react-admin";

const schema: Schema = {
  resources: {
    companies: {
      label: "Company",
      fields: [{ name: "name", type: "string", sortable: true, filterable: true, searchable: true }],
    },
  },
};

const client = createClient({ engineUrl, navigation: "client-routing", application: { name: "my-app", version: 1, seed } });
const dataProvider = createDataProvider(client, schema);
// <Admin dataProvider={dataProvider}>…</Admin>
```
