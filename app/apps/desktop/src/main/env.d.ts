// The build settings the main process reads (from .env.development, .env.production or .env.staging).
interface ImportMetaEnv {
  /** The server this build signs in to and sends every API request to. */
  readonly MAIN_VITE_SERVER_URL: string;
}
