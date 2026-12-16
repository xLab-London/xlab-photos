export class DatabaseClient {
  constructor(context) {
    this.context = context;
  }

  from() {
    const asset = JSON.parse(process.env.THUMBNAIL_FIXTURE_ASSET);
    const chain = {
      select() {
        return chain;
      },
      eq() {
        return chain;
      },
      maybeSingle: async () => ({ data: asset, error: null }),
    };
    return chain;
  }
}
