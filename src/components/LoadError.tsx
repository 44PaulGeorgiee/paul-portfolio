import { profile } from '@/data/profile'

/** Shown in place of a view that failed. A reload is the real recovery: React
 *  and the browser both remember a failed chunk for the life of the page. */
export default function LoadError() {
  return (
    <section className="legal-page" role="alert">
      <div className="legal-page__card">
        <h1 className="legal-page__title">This page didn't load.</h1>
        <div className="legal-page__body">
          <p>
            Check your connection and reload. If it keeps happening, email me at{' '}
            <a href={`mailto:${profile.email}`}>{profile.email}</a>.
          </p>
        </div>
        <button type="button" className="legal-page__back" style={{ margin: '24px 0 0' }} onClick={() => window.location.reload()}>
          Reload page
        </button>
      </div>
    </section>
  )
}
