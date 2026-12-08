import type { Cv } from './base';

function Header({ title }: { title?: string }) {
  return (
    <header>
      <h1>Ullas JS</h1>
      {title && <p className="headline">{title}</p>}
      <p className="contact">Kochi, Kerala, India | +91 90743 76257 | hello@ullasjs.com</p>
      <p className="contact">Portfolio: <a href="https://ullasjs.com">ullasjs.com</a> | <a href="https://www.linkedin.com/in/ullas-js-7694391b2">LinkedIn</a> | <a href="https://github.com/UllasJs">GitHub</a> | <a href="https://teeme.org">teeme.org</a></p>
    </header>
  );
}

/** "Digitrell, Kochi, India" -> name and place, so the title line reads "Role, Company". */
const splitCompany = (company: string) => {
  const i = company.indexOf(',');
  return i < 0 ? [company, ''] : [company.slice(0, i), company.slice(i + 1).trim()];
};

/** Same layout as resume/resume.html, filled from data. */
export function CvSheet({ cv }: { cv: Cv }) {
  return (
    <div className="cv sheet-cv">
      <Header title={cv.title} />

      <section>
        <h2>Professional Summary</h2>
        <p>{cv.summary}</p>
      </section>

      <section className="skills">
        <h2>Technical Skills</h2>
        {cv.skills.map((s) => <p key={s.label}><b>{s.label}:</b> {s.items}</p>)}
      </section>

      <section>
        <h2>Professional Experience</h2>
        {cv.jobs.map((j) => {
          const [name, place] = splitCompany(j.company);
          const sub = [place, j.note].filter(Boolean).join(' | ');
          return (
            <div key={j.role + j.company} className="job">
              <div className="row"><p className="role">{j.role}, {name}</p><span className="when">{j.when}</span></div>
              {sub && <p className="sub">{sub}</p>}
              <ul>{j.points.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          );
        })}
      </section>

      <section>
        <h2>Projects</h2>
        {cv.projects.map((p) => (
          <div key={p.name} className="proj">
            <div className="row">
              <p className="role">{p.name}{p.tagline && ` - ${p.tagline}`}</p>
              <span className="when">{p.link}</span>
            </div>
            <p className="sub">{p.stack}</p>
            <ul>{p.points.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ))}
      </section>

      <section>
        <h2>Education</h2>
        <div className="row"><p className="role">Bachelor of Technology (B.Tech), Computer Science</p><span className="when">2019 - 2023</span></div>
        <p>Vidya Academy of Science and Technology, Kerala, India | CGPA 8.6/10</p>
      </section>
    </div>
  );
}

export function LetterSheet({ paragraphs }: { paragraphs: string[] }) {
  return (
    <div className="cv sheet-letter">
      <Header />
      <div className="letter">
        <p>{new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <p>Dear hiring team,</p>
        {paragraphs.map((p) => <p key={p}>{p}</p>)}
        <p>Regards,<br />Ullas JS</p>
      </div>
    </div>
  );
}
