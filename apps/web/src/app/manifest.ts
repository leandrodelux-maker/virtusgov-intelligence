import type { MetadataRoute } from "next";

/** Manifesto web (PWA) com a identidade visual oficial VirtusGov Intelligence. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "VirtusGov Intelligence",
    short_name: "VirtusGov",
    description:
      "Plataforma nacional de inteligência sobre recursos públicos, governança financeira e transparência governamental.",
    start_url: "/painel",
    display: "standalone",
    background_color: "#08101E",
    theme_color: "#08101E",
    lang: "pt-BR",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
