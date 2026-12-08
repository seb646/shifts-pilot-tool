/**
 * Footer content that the SHIFTS team still has to confirm. A block shows only once its
 * values are set. PLACEHOLDERS: the [bracketed] values below are stand-ins so the full footer
 * can be reviewed; replace them (or set them back to null to hide a block) before launch.
 */
export const FOOTER = {
  /** TIDE's social links. Hidden for now; set to true to show them under the project blurb. */
  showSocial: false as boolean,
  social: [
    { network: 'linkedin', label: 'LinkedIn', href: 'https://www.linkedin.com/company/tide-impact/' },
    { network: 'instagram', label: 'Instagram', href: 'https://www.instagram.com/tide.impact/' },
  ],
  ethics: {
    /** REB protocol number, e.g. "RIS 12345". The "Ethics approval" block shows once this is set. */
    protocol: '[RIS 00000]' as string | null,
    /** Approval date as shown to participants, e.g. "January 15, 2027". */
    approved: '[Approval date]' as string | null,
  },
  /**
   * The study consent form participants agree to when they sign up: "consent form" in the
   * sign-up checkbox links to it (in a new tab, so the half-filled form isn't lost), and so does
   * the footer. /consent holds placeholder text until the approved form is added.
   */
  consentFormUrl: '/consent' as string | null,
  /** Who participants contact with questions about the study. */
  contact: {
    intro:
      'If you have questions about this study, please contact the Toronto Initiative for Diversity & Excellence at the University of Toronto:',
    email: 'tide@utoronto.ca',
  },
  /** University of Toronto Human Research Ethics Program, for participant rights questions. */
  rights: { email: 'ethics.review@utoronto.ca', phone: '416-946-3273', tel: '+14169463273' },
} as const
