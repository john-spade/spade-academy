module.exports = {
  // The dashboard owns sign-in and registration; this site only links to it.
  appUrl: process.env.APP_URL || "http://localhost:5173",
  name: "Verge Academy",
  description: "California-focused security training for applicants and workforce teams.",
  // Canonical origin. Every absolute URL in metadata, the sitemap and the
  // structured data is built from this, so a domain change is one edit.
  url: (process.env.SITE_URL || "https://vergeacademy.com").replace(/\/+$/, ""),
  email: "academy@spadesecurityservices.com",
  phone: "(888) 772-3301",

  // Default social card. Absolute URL is required by Open Graph.
  socialImage: "/assets/workforce-collage-team.png",

  // Entity details. Answer engines resolve an organization far more reliably
  // when the operator, its parent, and the service area are stated explicitly
  // rather than inferred from prose.
  legalName: "Verge Academy",
  parentOrganization: {
    name: "SPADE Security Services",
    url: "https://spadesecurityservices.com",
    description:
      "Veteran-founded security operator in Rocklin, California, providing guards and patrol, video monitoring, drones and robotics, Live Scan and notary services across Northern California.",
  },
  address: {
    locality: "Rocklin",
    region: "CA",
    country: "US",
  },
  areaServed: "California",
  foundingYear: 2024,
  sameAs: ["https://spadesecurityservices.com"],
};
