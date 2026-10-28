// The consuming Vite apps resolve image imports to URLs (vite/client declares the same).
declare module "*.png" {
  const src: string;
  export default src;
}
declare module "*.mp4" {
  const src: string;
  export default src;
}
declare module "*.jpg" {
  const src: string;
  export default src;
}
