import Link from 'next/link'
import React from 'react'

/** Above the survey versions, sections and questions lists: the way into the survey editor. */
export function SurveyEditorLink() {
  return (
    <div className="survey-editor-link">
      <p>Edit the survey section by section, with each question’s rows, conditions and citations on one screen.</p>
      <Link className="shifts-btn shifts-btn--primary shifts-btn--small" href="/admin/survey">
        Open the survey editor
      </Link>
    </div>
  )
}
