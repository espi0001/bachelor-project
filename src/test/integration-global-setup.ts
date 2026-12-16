/** Stops the integration tests before any test runs unless DATABASE_URL points at a database on this machine. */

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export default function assertLocalDatabase() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("Missing DATABASE_URL. Start the local database with npm run dev:all.");
  if (!LOCAL_HOSTS.includes(new URL(url).hostname)) {
    throw new Error("Integration tests write to the database, so DATABASE_URL must point at localhost or 127.0.0.1.");
  }
}
