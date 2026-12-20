declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    GRANTS?: R2Bucket;
    RUBARU_VAULT?: string;
    RUBARU_OWNER?: string;
  }
}
