const SITE_URL = (process.env.SITE_URL || "https://vergeacademy.com").replace(/\/+$/, "");

/** Collapse whitespace and strip tags so text is safe inside JSON-LD. */
const plain = (html) =>
  String(html)
    .replace(/<[^>]*>/g, "")
    .replace(/&mdash;/g, "—")
    .replace(/&ndash;/g, "–")
    .replace(/&rsquo;/g, "’")
    .replace(/&lsquo;/g, "‘")
    .replace(/&ldquo;/g, "“")
    .replace(/&rdquo;/g, "”")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

/**
 * Reads the FAQ accordions out of the rendered page and returns them as
 * question/answer pairs.
 *
 * Derived from the markup rather than duplicated in front matter, so the
 * structured data cannot drift from what a reader actually sees — which is
 * exactly the mismatch that gets FAQ rich results withdrawn.
 */
const extractFaq = (html) => {
  const list = html.match(/<div class="faq-list">([\s\S]*?)<\/div>/);
  if (!list) return [];

  const pairs = [];
  const item = /<details[^>]*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/g;
  let match;
  while ((match = item.exec(list[1])) !== null) {
    const question = plain(match[1]);
    const answer = plain(match[2]);
    if (question && answer) pairs.push({ question, answer });
  }
  return pairs;
};

/** Breadcrumbs from the URL path, using each segment as a readable name. */
const breadcrumbs = (url) => {
  const segments = url.split("/").filter(Boolean);
  const trail = [{ name: "Home", url: SITE_URL + "/" }];
  let path = "";
  for (const segment of segments) {
    path += `/${segment}`;
    trail.push({
      name: segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
      url: `${SITE_URL}${path}/`,
    });
  }
  return trail;
};

/** @param {import('@11ty/eleventy').UserConfig} eleventyConfig */
module.exports = function (eleventyConfig) {
  eleventyConfig.addPassthroughCopy({ "src/assets": "assets" });

  eleventyConfig.addFilter("absoluteUrl", (path) => {
    if (!path) return SITE_URL + "/";
    if (/^https?:\/\//.test(path)) return path;
    return SITE_URL + (path.startsWith("/") ? path : `/${path}`);
  });

  eleventyConfig.addFilter("isoDate", (value) => {
    const date = value ? new Date(value) : new Date();
    return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
  });

  eleventyConfig.addFilter("plainText", plain);

  /** Every indexable page, for the sitemap and llms.txt. */
  eleventyConfig.addCollection("indexable", (collection) =>
    collection
      .getAll()
      .filter((item) => {
        if (item.data.eleventyExcludeFromCollections) return false;
        if (item.data.noindex) return false;
        if (!item.url || item.url === false) return false;
        return item.url.endsWith("/");
      })
      .sort((a, b) => a.url.localeCompare(b.url))
  );

  /**
   * Injects FAQPage structured data into any page that renders an accordion.
   * Runs as a transform so it sees the final HTML, which is the only place the
   * questions and answers actually exist.
   */
  eleventyConfig.addTransform("faqSchema", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;

    const faq = extractFaq(content);
    if (faq.length === 0) return content;

    const schema = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map((entry) => ({
        "@type": "Question",
        name: entry.question,
        acceptedAnswer: { "@type": "Answer", text: entry.answer },
      })),
    };

    const tag = `<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
    return content.replace("</head>", `${tag}</head>`);
  });

  /** Breadcrumbs for every page below the root. */
  eleventyConfig.addTransform("breadcrumbSchema", function (content) {
    if (!(this.page.outputPath || "").endsWith(".html")) return content;
    const url = this.page.url || "/";
    if (url === "/") return content;

    const trail = breadcrumbs(url);
    const schema = {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: trail.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: crumb.url,
      })),
    };

    const tag = `<script type="application/ld+json">${JSON.stringify(schema)}</script>`;
    return content.replace("</head>", `${tag}</head>`);
  });

  return {
    dir: {
      input: "src",
      includes: "_includes",
      data: "_data",
      output: "_site",
    },
    templateFormats: ["html", "md", "njk"],
  };
};
