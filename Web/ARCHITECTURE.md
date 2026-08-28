# Verge marketing website architecture

## Purpose and positioning

**Working assumption:** Verge is the public-facing marketing brand for SPADE Academy's California security-training offering. If Verge is a separate brand, replace the SPADE references before launch.

The site has two conversion paths:

1. A California applicant chooses a clear training path, creates an account, and enrolls.
2. A security employer requests a workforce-compliance consultation, then purchases seats and manages learner progress.

The central promise is practical: **clear training paths, accountable records, and a direct route into security work.** Avoid claiming BSIS approval, certification, guaranteed employment, or legal advice unless the relevant approval, curriculum, and evidence are in place.

California's official guard-registration guidance requires Power to Arrest training, describes 32 hours of security-officer training within the first six months, and requires eight hours of annual continuing training. The marketing site should link applicants to the official requirements rather than paraphrasing them as legal advice. [BSIS guard-registration fact sheet](https://bsis.ca.gov/forms_pubs/guard_fact.shtml)

## Design direction

**Design read:** a trust-first California training platform for job seekers and operations leaders, with a calm, authoritative, mobile-first visual language.

| Design decision | Specification |
| --- | --- |
| Theme | Light-first. Use a system-aware dark mode only after the visual identity is approved. Do not mix light and dark sections on a single page. |
| Background | `#F1F1F1` |
| Ink and navy foundation | `#091018` |
| Brand accent | `#D0A868` for primary actions, key highlights, and active states only |
| Supporting navy | `#16324A` for subdued banners, charts, and deep surfaces |
| Heading type | Licensed/self-hosted **Grotesk Latin** variable font, 600-700 weight. Fallback: Arial, sans-serif. |
| Body type | **DM Sans**, 400-600 weight, self-hosted if possible. Fallback: Arial, sans-serif. |
| Shape rule | 12px radius on panels, 8px on fields, full-pill only for compact tags and buttons. |
| Motion | Static by default. Use brief opacity and transform transitions for navigation, buttons, and disclosure panels. Respect `prefers-reduced-motion`. |

Use photography of real instructors, training environments, and California security operations. Do not use fake product screenshots, generic police imagery, weapon imagery in hero areas, or stock “corporate handshake” photos.

### Mobile rules

- Design at 360px first. Support 320px without horizontal scrolling.
- Keep one-column content through 767px. Two columns begin at 768px only when each column remains readable.
- Navigation becomes a full-screen, keyboard-accessible menu under 1024px.
- Primary mobile CTAs use full width. Secondary CTAs remain text links or outlined buttons.
- Pricing comparison becomes stacked plan cards. Tables never force horizontal reading.
- Forms have one column, 48px minimum touch targets, visible labels, and inline validation.
- Reserve media dimensions and load the hero image first to reduce layout shift.

## Site map

```text
/
├── training/                         Individual learning hub
│   ├── california-guard-card/        Core applicant conversion page
│   ├── continuing-education/         Renewal and ongoing training
│   ├── drone-training/               Only if an active offering exists
│   └── course/[slug]/                Course detail, generated from CMS/API data
├── employers/                        Corporate landing page
│   ├── workforce-training/           Product and compliance value proposition
│   ├── implementation/               Onboarding and administration process
│   └── request-a-consultation/       Lead form
├── pricing/                          Personal and corporate pricing
├── resources/                        SEO and applicant education hub
│   ├── california-guard-card-guide/
│   ├── training-requirements/
│   ├── employer-compliance-guide/
│   └── articles/[slug]/
├── about/                            Mission, veteran-led team, training standards
├── contact/                          General inquiry form
├── login/                            Links to the existing learner application
├── enroll/                           Checkout handoff, not a static page
├── certificate/[code]/               Public certificate verification lookup
├── privacy/
└── terms/
```

## Page blueprints and content

### Home

1. **Navigation:** logo, Training, Employers, Pricing, Resources, Login. Primary action: `Start your training`.
2. **Split hero:** `Build a security career with a clear next step.` Supporting copy: `California-focused training for applicants and teams that need reliable records.` Actions: `Explore training` and `Train your team`.
3. **Trust strip:** only verified credentials, approvals, affiliations, or real partner logos. Until verified, use a concise factual statement about the operating team instead.
4. **Choose your path:** an applicant route and an employer route, expressed as two unequal editorial panels, not generic feature cards.
5. **Training path:** a vertical timeline from select training to complete course to keep records. Link to the official BSIS requirement guide.
6. **Why Verge:** instructor expertise, mobile learning, certificate records, and human support. Each claim needs an operational proof point before publication.
7. **Employer proof:** workforce visibility, site-specific curriculum, and renewal reminders.
8. **Short testimonial or instructor quote:** only real, permissioned content.
9. **Final conversion band:** individual enrollment and employer consultation remain separate calls to action.
10. **Footer:** contact details, legal links, accessibility statement, social links, and certificate verification.

### California Guard Card page

1. Plain-language hero: `Understand the path. Complete the training. Keep moving.`
2. What this pathway covers and who it is for.
3. A requirement explainer that links to BSIS. Do not publish a legal checklist without compliance review.
4. Course format, time commitment, instructor location or attendance method, and what is included.
5. Pricing summary with state and Live Scan fees clearly excluded unless they are truly included.
6. Certificate and record-keeping explanation.
7. Frequently asked questions: eligibility, time, training format, refunds, and support.
8. Enrollment CTA and a support contact.

### Employers page

1. Hero: `Know who is trained, what is due, and where your team stands.`
2. Operational problems: dispersed records, inconsistent site training, missed renewal windows.
3. Workflow: import roster, assign learning, monitor completion, export records.
4. Three operating capabilities: compliance tracking, site-specific learning, and accountable certificates.
5. Implementation plan with real timing only after operations confirm it.
6. Corporate pricing direction.
7. Consultation form and privacy assurance.

### Pricing page

1. Headline: `Pricing that matches how you train.`
2. Toggle or anchored comparison: Personal and Corporate. Do not hide prices behind a calculator.
3. Personal offers and clear exclusions.
4. Corporate annual subscription structure with a `Request a proposal` action.
5. Add-ons: live instruction, custom site curriculum, imports, and branded reporting. Quote separately.
6. Refund and contract links.

### Resources page

Use this page to earn California applicant search traffic and reduce support tickets. Each article has an author, review date, source links, and a careful disclaimer. Start with:

- California guard-card path: what to prepare
- Required training and record retention
- What employers should keep for their security workforce
- How annual training fits into an employee training calendar

## Recommended pricing model

Prices below are a recommended launch hypothesis, not a published commitment. Review costs, approvals, instructor capacity, payment fees, refunds, and legal wording before launch.

### Personal: one-time pathway purchase

| Offer | Suggested launch price | Includes | Excludes |
| --- | ---: | --- | --- |
| Personal course | $14.99 per course | Learner access, progress tracking, and a completion record when requirements are met | State application fees, Live Scan, and any separately scheduled practical or classroom requirement |

This low-friction pricing supports course-by-course enrollment. Confirm delivery costs and any required instructor time before publishing a course that includes live or in-person training.

### Corporate: annual compliance subscription

| Element | Suggested launch price | Purpose |
| --- | ---: | --- |
| Corporate course | $9.99 per learner, per course | Discounted learner access through a workforce account |
| Custom site curriculum | Proposal only | Pays for discovery, instructional design, review, and maintenance |
| Live or on-site training | Proposal only | Varies by site, instructor travel, schedule, and class size |

The sales call should confirm headcount, locations, site-specific curriculum, reporting needs, and renewal dates before quoting any implementation or live-instruction services.

Competitor examples currently show low prices for individual online components, while California compliance and in-person delivery requirements can materially change the true cost. Treat competitor pricing as market context, not a compliance source. [Example California course pricing](https://bsisguardcard.com/) [Official BSIS requirements](https://bsis.ca.gov/forms_pubs/guard_fact.shtml)

## Content operating model

| Content type | Source of truth | Owner | Review trigger |
| --- | --- | --- |
| Core marketing copy | Eleventy content files | Marketing | Quarterly |
| Course summaries and availability | Backend course catalog | Training operations | On publish/unpublish |
| Price and promotions | Backend commerce catalog | Operations and finance | Before every campaign |
| Requirements guidance | Reviewed editorial content | Compliance owner | At least quarterly and after regulatory change |
| Testimonials and partner marks | Consent-tracked asset library | Marketing | Before publication |
| Legal pages | Versioned static content | Legal/compliance owner | Every policy change |

## System architecture

```text
Visitor
  -> Eleventy marketing site (static HTML, CSS, optimized media)
      -> public course and price read API
      -> form API for contact, consultation, and enrollment intent
      -> learner app for login, learning, and certificate records
  -> payment provider hosted checkout
      -> signed webhook to backend
          -> enrollment, payment, organization seat, notification records
          -> learner dashboard and certificate generation
```

### Responsibility boundaries

| Layer | Responsibility |
| --- | --- |
| `Web` | Fast marketing pages, SEO, accessible forms, course discovery, content education. It never stores secrets or processes card data. |
| Existing frontend | Authenticated learner and administrator experience. |
| Existing backend | Identity, catalog, learning progress, quiz attempts, certificates, notifications, storage, and Redis-backed transient work. |
| Payment provider | Hosted payment collection, tax handling as configured, and signed webhooks. |
| Email/CRM provider | Transactional notices, lead routing, nurture journeys, and unsubscribe management. |

### Backend changes required before commercial launch

The current backend supports users, courses, learning modules, progress, quizzes, certificates, and notifications. It does **not** yet have organizations, enrollments, public catalog access, lead capture, or payment handling. Add the following deliberately rather than overloading the current `users` table.

```text
organizations
  id, name, billing_email, status, created_at

organization_members
  organization_id, user_id, role (OWNER, ADMIN, MANAGER, LEARNER)

catalog_products
  id, course_id, audience (PERSONAL, CORPORATE), status, display_price,
  provider_price_id, requires_quote

enrollments
  id, user_id, course_id, organization_id nullable, status,
  source, enrolled_at, expires_at nullable

orders
  id, purchaser_user_id nullable, organization_id nullable, status,
  currency, subtotal_cents, provider_checkout_id, provider_payment_id

order_items
  order_id, catalog_product_id, quantity, unit_amount_cents

seat_allocations
  organization_id, catalog_product_id, purchased_count, assigned_count,
  renewal_at

leads
  id, type (CONTACT, CORPORATE_DEMO, PERSONAL_INTEREST), name, email,
  company nullable, headcount nullable, message, consent_at, source, created_at

course_compliance_rules
  course_id, jurisdiction, completion_hours, recurrence_months nullable,
  evidence_requirement, reviewed_at, reviewed_by

audit_events
  id, actor_id nullable, organization_id nullable, event_type, entity_type,
  entity_id, metadata, created_at
```

Use a separate role set for organization members. Do not make every corporate administrator an application-wide `ADMIN`.

### Proposed public API boundary

```text
GET  /api/public/courses
GET  /api/public/courses/:slug
GET  /api/public/pricing
POST /api/public/leads
POST /api/public/checkout-sessions
POST /api/webhooks/payment-provider
GET  /api/public/certificates/:code
```

Apply rate limits to public form and checkout endpoints, validate all input server-side, add bot protection, and log consent. Checkout creation must calculate all prices on the server from `catalog_products`, never from a browser-submitted amount.

## Workflows

### Personal applicant

1. Applicant arrives through a search page, referral, or campaign.
2. They read the California pathway page and choose an eligible course.
3. The site creates a hosted checkout session or captures an interest lead if the course requires a scheduled session.
4. The payment webhook verifies the event, creates the order and enrollment, and sends the account invitation.
5. The learner completes training in the existing application.
6. The backend issues a completion record or certificate only after the defined completion rules are satisfied.
7. Renewal reminders are scheduled from the enrollment or compliance rule, not from a hard-coded page date.

### Corporate buyer

1. Buyer submits the consultation form with headcount, locations, and training need.
2. CRM assigns the lead and records consent and source.
3. Sales creates a proposal. Operations confirms the regulatory and instructional scope.
4. On signed agreement and payment, the backend creates an organization and seat allocation.
5. An organization owner uploads a roster or sends invitations, then assigns training.
6. Managers review completion, overdue training, and exportable records.
7. Renewal jobs notify managers before due dates and produce an audit trail.

## Build sequence

1. Confirm brand relationship between Verge and SPADE, legal entity, approved courses, instructor format, and refund policy.
2. Build the static shell: global tokens, responsive navigation, footer, metadata, sitemap, robots file, and legal-page placeholders.
3. Build Home, California Guard Card, Employers, Pricing, About, Contact, and Resources templates.
4. Add public catalog and lead APIs with rate limiting and observability.
5. Add payment, enrollment, organizations, seats, and webhook processing.
6. Add certificate verification, analytics events, consent capture, and error monitoring.
7. Perform accessibility, mobile-device, security, SEO, and compliance review before launch.

## Launch metrics

- Applicant conversion: course-page view to checkout start to paid enrollment.
- Corporate conversion: qualified consultation request to proposal to closed account.
- Activation: invited learner to first lesson within seven days.
- Completion: enrolled learner to compliant completion by required due date.
- Support burden: requirements-related tickets per 100 enrollments.
- Quality: Core Web Vitals, WCAG 2.2 AA checks, failed-payment recovery, and webhook reconciliation.
