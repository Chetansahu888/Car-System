import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen, Search, ArrowRight, CheckCircle2, FileText, Lock,
  Info, ListOrdered, Sparkles, GitBranch, Compass
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { workflowPages, workflowRoutes } from './workflowGuideData';
import { workflowPagesEn, workflowRoutesEn } from './workflowGuideDataEn';
import MermaidDiagram from './MermaidDiagram';
import './WorkflowGuide.css';

const UI_TEXT = {
  hi: {
    subtitle: 'पूरा सिस्टम आसान Mermaid diagram और step-by-step हिंदी निर्देशों के साथ समझें।',
    badge: (n) => `${n} pages · हिंदी`,
    rules: [
      ['सही गाड़ी पहचानें', 'Vehicle ID (CAR-xxxx) या Reg. No. मिलाकर ही entry करें।'],
      ['Document देखकर भरें', '* वाले जरूरी fields और तारीख/रकम paper से मिलाएँ।'],
      ['Send और Paid अलग हैं', 'Actual = queue में भेजा · Paid = Sheet से payment confirm हुआ।'],
    ],
    pickFlow: 'कौन-सा काम समझना है? एक flow चुनें:',
    diagramSuffix: 'Complete Workflow Diagram',
    flowPages: 'इस flow के pages खोलें:',
    searchPlaceholder: 'Page या काम खोजें…',
    searchAria: 'Workflow guide में खोजें',
    allPages: 'सभी PAGES',
    noResults: 'इस नाम से कोई page नहीं मिला।',
    openPage: 'Page खोलें',
    adminOnly: 'Admin का काम',
    askAdmin: 'Access के लिए admin से कहें',
    viewOnlyNotice: 'आपके पास इस page का View Only access है। Entry बदलने के लिए Full access चाहिए।',
    miniSuffix: 'एक नज़र में Flow',
    whenTitle: 'कब खोलें?',
    readyTitle: 'क्या तैयार रखें?',
    stepsTitle: 'कदम-दर-कदम कैसे करें (Steps)',
    fieldsTitle: 'Form में क्या भरना है?',
    insuranceLink: 'Insurance की हर field और भरे हुए examples की पूरी guide खोलें',
    exampleTitle: 'आसान उदाहरण',
    resultTitle: 'Save / Submit के बाद क्या होगा?',
    nextLabel: 'अगला संबंधित page:',
    empty: 'निर्देश देखने के लिए search बदलें या ऊपर कोई flow चुनें।',
    footer: 'यह guide पढ़ने से कोई entry save या change नहीं होती। असली काम संबंधित page पर करें।',
    claimStages: ['Claim of Accident', 'Process of Claim', 'Claim Settlement', 'Claim Amount Received'],
  },
  en: {
    subtitle: 'Understand the entire fleet system with clear Mermaid diagrams and step-by-step guides.',
    badge: (n) => `${n} pages · English`,
    rules: [
      ['Match the exact vehicle', 'Always confirm Vehicle ID (CAR-xxxx) or Reg. No. before saving.'],
      ['Verify from documents', 'Check * required fields, dates, and amounts against official papers.'],
      ['Sent ≠ Paid', 'Actual = sent to queue · Paid = confirmed in the Payment sheet.'],
    ],
    pickFlow: 'Which workflow do you want to learn? Pick one:',
    diagramSuffix: 'Complete Workflow Diagram',
    flowPages: 'Open pages in this flow:',
    searchPlaceholder: 'Search page or task…',
    searchAria: 'Search workflow guide',
    allPages: 'ALL PAGES',
    noResults: 'No matching page found.',
    openPage: 'Open Page',
    adminOnly: 'Admin only',
    askAdmin: 'Ask admin for access',
    viewOnlyNotice: 'You have View Only access to this page. Full access is required to add or edit entries.',
    miniSuffix: 'Flow at a Glance',
    whenTitle: 'When to open?',
    readyTitle: 'Keep ready',
    stepsTitle: 'Step-by-step Guide',
    fieldsTitle: 'What to fill in the form',
    insuranceLink: 'Open the full field-by-field Insurance form guide with examples',
    exampleTitle: 'Quick Example',
    resultTitle: 'What happens after Save / Submit?',
    nextLabel: 'Next related page:',
    empty: 'Try a different search or pick a workflow above.',
    footer: 'Reading this guide does not save or modify any records. Perform actions on the actual page.',
    claimStages: ['Claim of Accident', 'Process of Claim', 'Claim Settlement', 'Claim Amount Received'],
  },
};

export default function WorkflowGuide() {
  const { currentUser, hasPageAccess, canEditPage } = useAuth();
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem('wg_lang') === 'en' ? 'en' : 'hi'; } catch { return 'hi'; }
  });
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('purchase_car');
  const [routeId, setRouteId] = useState('new-car');

  const changeLang = (next) => {
    setLang(next);
    try { localStorage.setItem('wg_lang', next); } catch {}
  };

  const t = UI_TEXT[lang];
  const activeRoutes = lang === 'en' ? workflowRoutesEn : workflowRoutes;
  const activePages = lang === 'en' ? workflowPagesEn : workflowPages;

  const route = activeRoutes.find(item => item.id === routeId) || activeRoutes[0];
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = activePages.filter(page =>
    [page.title, page.group, page.summary, page.when, page.ready, ...page.fields.flat(), ...page.steps.flat()]
      .join(' ').toLocaleLowerCase().includes(normalizedQuery)
  );
  const selected = filtered.find(page => page.id === selectedId) || filtered[0];
  const canOpen = selected && (selected.adminOnly ? currentUser?.role === 'admin' : hasPageAccess(selected.id));
  const viewOnly = canOpen && !selected.adminOnly && !canEditPage(selected.id);

  const choosePage = (id) => {
    setQuery('');
    setSelectedId(id);
  };

  const chooseRoute = (item) => {
    setRouteId(item.id);
    if (item.pages?.length) setSelectedId(item.pages[0]);
  };

  return (
    <section className="workflow-guide" aria-labelledby="workflow-guide-title" lang={lang}>
      {/* Header */}
      <div className="wg-heading">
        <div className="wg-heading-icon"><BookOpen size={22} /></div>
        <div>
          <h2 id="workflow-guide-title">Workflow & Training Guide</h2>
          <p>{t.subtitle}</p>
        </div>
        <div className="wg-heading-right">
          <div className="wg-lang-toggle" role="group" aria-label="Language / भाषा">
            <button type="button" aria-pressed={lang === 'hi'} className={lang === 'hi' ? 'active' : ''} onClick={() => changeLang('hi')}>
              हिंदी
            </button>
            <button type="button" aria-pressed={lang === 'en'} className={lang === 'en' ? 'active' : ''} onClick={() => changeLang('en')}>
              English
            </button>
          </div>
          <span className="wg-count">{t.badge(activePages.length)}</span>
        </div>
      </div>

      {/* 3 Golden Rules */}
      <div className="wg-basics-bar">
        {t.rules.map(([title, desc], idx) => (
          <div className="wg-basic-chip" key={title}>
            <span>{idx + 1}</span>
            <div><b>{title}</b><small>{desc}</small></div>
          </div>
        ))}
      </div>

      {/* Visual Workflow Picker */}
      <div className="wg-routes-section">
        <div className="wg-section-label">
          <GitBranch size={14} /> <span>{t.pickFlow}</span>
        </div>
        <div className="wg-route-cards" role="tablist" aria-label="Workflow diagrams">
          {activeRoutes.map(item => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={routeId === item.id}
              className={`wg-route-card${routeId === item.id ? ' active' : ''}`}
              onClick={() => chooseRoute(item)}
            >
              <span className="wg-route-emoji" aria-hidden="true">{item.emoji}</span>
              <div>
                <strong>{item.title}</strong>
                <small>{item.short}</small>
              </div>
            </button>
          ))}
        </div>

        {/* Full End-to-End Mermaid Flowchart */}
        <MermaidDiagram
          key={`${lang}-${route.id}`}
          chart={route.mermaid}
          title={`${route.emoji} ${route.title} — ${t.diagramSuffix}`}
          caption={route.note}
        />

        {/* Quick clickable page chips */}
        <div className="wg-route-chips">
          <span>{t.flowPages}</span>
          {route.pages.map((id, i) => {
            const p = activePages.find(page => page.id === id);
            if (!p) return null;
            return (
              <button
                key={id}
                type="button"
                className={`wg-route-chip${selected?.id === id ? ' active' : ''}`}
                onClick={() => choosePage(id)}
              >
                {i + 1}. {p.title}
              </button>
            );
          })}
        </div>
      </div>

      {/* Page-by-Page Visual Guide */}
      <div className="wg-content">
        <aside className="wg-pages" aria-label={t.allPages}>
          <label className="wg-search">
            <Search size={15} />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder={t.searchPlaceholder}
              aria-label={t.searchAria}
            />
          </label>
          <p className="wg-list-label">{t.allPages} <span>{filtered.length}</span></p>
          <div className="wg-page-list">
            {filtered.map(page => (
              <button
                type="button"
                key={page.id}
                aria-pressed={selected?.id === page.id}
                onClick={() => setSelectedId(page.id)}
              >
                <span className="wg-page-number">{String(activePages.indexOf(page) + 1).padStart(2, '0')}</span>
                <span><b>{page.title}</b></span>
                {page.adminOnly ? <Lock size={12} aria-label={t.adminOnly} /> : <ArrowRight size={13} aria-hidden="true" />}
              </button>
            ))}
            {!filtered.length && <p className="wg-no-results">{t.noResults}</p>}
          </div>
        </aside>

        {selected ? (
          <article className="wg-detail" aria-label={selected.title}>
            {/* Page Heading */}
            <div className="wg-detail-heading">
              <div>
                <span className="wg-eyebrow">{selected.group}</span>
                <h3>{selected.title}</h3>
                <p className="wg-summary">{selected.summary}</p>
              </div>
              {canOpen ? (
                <Link to={selected.path} className="btn btn-primary wg-open-btn">
                  {t.openPage} <ArrowRight size={15} />
                </Link>
              ) : (
                <span className="wg-access">
                  <Lock size={14} /> {selected.adminOnly ? t.adminOnly : t.askAdmin}
                </span>
              )}
            </div>

            {viewOnly && <p className="wg-permission">{t.viewOnlyNotice}</p>}

            {/* Mini Page Mermaid Diagram */}
            {selected.diagram && (
              <MermaidDiagram
                key={`mini-${lang}-${selected.id}`}
                chart={selected.diagram}
                title={`${selected.title} — ${t.miniSuffix}`}
                compact
              />
            )}

            {/* When & What to keep ready */}
            <div className="wg-purpose-cards">
              <div className="wg-purpose-box">
                <div className="wg-box-title"><Compass size={15} /> {t.whenTitle}</div>
                <p>{selected.when}</p>
              </div>
              <div className="wg-purpose-box amber">
                <div className="wg-box-title"><Info size={15} /> {t.readyTitle}</div>
                <p>{selected.ready}</p>
              </div>
            </div>

            {/* Steps */}
            <div className="wg-block">
              <h4><ListOrdered size={16} /> {t.stepsTitle}</h4>
              <ol className="wg-steps">
                {selected.steps.map(([title, description], index) => (
                  <li key={title}>
                    <span className="wg-step-num">{index + 1}</span>
                    <div>
                      <b>{title}</b>
                      <p>{description}</p>
                    </div>
                  </li>
                ))}
              </ol>

              {selected.id === 'accident_claims' && (
                <div className="wg-claim-stages">
                  {[
                    [t.claimStages[0], '/accident-claims/claim-of-accident'],
                    [t.claimStages[1], '/accident-claims/process-of-claim'],
                    [t.claimStages[2], '/accident-claims/claim-settlement'],
                    [t.claimStages[3], '/accident-claims/claim-amount-received'],
                  ].map(([label, path], i) =>
                    canOpen ? (
                      <Link key={path} to={path}>{i + 1}. {label} <ArrowRight size={14} /></Link>
                    ) : (
                      <span key={path}>{i + 1}. {label}</span>
                    )
                  )}
                </div>
              )}
            </div>

            {/* Fields checklist */}
            <div className="wg-block">
              <h4><FileText size={16} /> {t.fieldsTitle}</h4>
              <div className="wg-field-grid">
                {selected.fields.map(([label, description]) => (
                  <div className="wg-field-item" key={label}>
                    <b>{label}</b>
                    <p>{description}</p>
                  </div>
                ))}
              </div>
              {selected.insuranceGuide && (
                <a className="wg-insurance-link" href="/insurance-guide-demo.html" target="_blank" rel="noopener noreferrer">
                  {t.insuranceLink} <ArrowRight size={15} />
                </a>
              )}
            </div>

            {/* Example + Result */}
            <div className="wg-bottom-pair">
              <div className="wg-example-box">
                <div className="wg-box-title"><Sparkles size={15} /> {t.exampleTitle}</div>
                <p>{selected.example}</p>
              </div>
              <div className="wg-result-box">
                <div className="wg-box-title"><CheckCircle2 size={15} /> {t.resultTitle}</div>
                <p>{selected.result}</p>
              </div>
            </div>

            {/* Next related pages */}
            {selected.next?.length > 0 && (
              <div className="wg-next">
                <b>{t.nextLabel}</b>
                <div>
                  {selected.next.map(id => {
                    const nextPage = activePages.find(page => page.id === id);
                    if (!nextPage) return null;
                    return (
                      <button type="button" key={id} onClick={() => choosePage(id)}>
                        {nextPage.title} <ArrowRight size={13} />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </article>
        ) : (
          <div className="wg-empty">
            <BookOpen size={30} />
            <p>{t.empty}</p>
          </div>
        )}
      </div>

      <p className="wg-footer">{t.footer}</p>
    </section>
  );
}
