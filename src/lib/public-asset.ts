/**
 * Path of a file in `public/`, correct wherever the app is served from: at the
 * root (desktop, phone, dev) the base is "/", on the website it is "/AiBeta/".
 * A bare "/logo.svg" would leave the beta page and hit another site.
 */
export function publicAsset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, '')}`
}
