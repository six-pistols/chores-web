// Filled in after registering the app with Microsoft (see README.md). Not a secret:
// a client ID only names the app; your data still needs your own Microsoft sign-in.
const CONFIG = {
  clientId: "b2365411-85a5-424d-a7ef-8f7e05525fd1",
  folder: "Chores",          // OneDrive folder the PC app uses
  push: { url: "https://rhythm-rest.rhythm-gym.workers.dev", key: "BM1KS4kFrdGoT0GWI759tdKht9gERDCqouFJmCqs6G_O4wtbFoxa6XjJzUK_sIFzMnN2FG76HJSQ49L3VyBeBLQ" },   // rest-over ping server (push-worker/), public values
  data: { url: "https://rhythm-data.rhythm-gym.workers.dev" },
};
