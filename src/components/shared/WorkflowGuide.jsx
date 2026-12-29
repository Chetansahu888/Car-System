import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Search, ArrowRight, CheckCircle2, FileText, Lock, ChevronDown, Info, ListOrdered } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { workflowPages, workflowRoutes } from './workflowGuideData';
import './WorkflowGuide.css';

export default function WorkflowGuide() {
  const { currentUser, hasPageAccess, canEditPage } = useAuth();
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState('purchase_car');
  const [routeId, setRouteId] = useState('new-car');
  const [activeTab, setActiveTab] = useState('overview');
  const route = workflowRoutes.find(item => item.id === routeId);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const filtered = workflowPages.filter(page =>
    [page.title, page.group, page.when, page.ready, ...page.fields.flat(), ...page.steps.flat()]
      .join(' ').toLocaleLowerCase().includes(normalizedQuery)
  );
  const selected = filtered.find(page => page.id === selectedId) || filtered[0];
  const canOpen = selected && (selected.adminOnly ? currentUser?.role === 'admin' : hasPageAccess(selected.id));
  const viewOnly = canOpen && !selected.adminOnly && !canEditPage(selected.id);

  const choosePage = id => { setQuery(''); setSelectedId(id); setActiveTab('overview'); };

  return (
    <section className="workflow-guide" aria-labelledby="workflow-guide-title" lang="hi">
      <div className="wg-heading">
        <div className="wg-heading-icon"><BookOpen size={24} /></div>
        <div>
          <h2 id="workflow-guide-title">Workflow & Training Guide</h2>
          <p>हर page पर काम करने और form भरने के आसान हिंदी निर्देश।</p>
        </div>
        <span className="wg-count">{workflowPages.length} pages · हिंदी में</span>
      </div>

      <details className="wg-starting-tips"><summary><Info size={15} /> पहली बार काम कर रहे हैं? <span>3 जरूरी बातें</span><ChevronDown size={14} /></summary><div className="wg-basics">
        <div><b>1. सही car पहचानें</b><span>Vehicle ID / registration मिलाएँ। पुरानी entry हो तो उसी में update करें।</span></div>
        <div><b>2. Document देखकर भरें</b><span>* वाले fields जरूरी हैं। Auto-filled तारीख और रकम भी जाँचें।</span></div>
        <div><b>3. Save के बाद पुष्टि करें</b><span>Success message, list में entry और अगला pending stage जाँचें।</span></div>
      </div></details>

      <div className="wg-journey">
        <label className="wg-work-select">कार्य चुनें
          <select value={routeId} onChange={event => {
            const item = workflowRoutes.find(item => item.id === event.target.value);
            setRouteId(item.id); choosePage(item.pages[0]);
          }}>{workflowRoutes.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select>
        </label>
        <div className="wg-journey-path">
        <div className="wg-flow" aria-label={`${route.title} के संबंधित pages`}>
          {route.pages.map((id, index) => {
            const page = workflowPages.find(item => item.id === id);
            return <div className="wg-flow-item" key={id}>
              {index > 0 && <ArrowRight size={13} aria-hidden="true" />}
              <button type="button" onClick={() => choosePage(id)} aria-pressed={selected?.id === id}>
                {page.title}
                {route.id === 'new-car' && ['vehicle_emi', 'insurance', 'fastag'].includes(id) && <small>लागू हो तो</small>}
              </button>
            </div>;
          })}
        </div>
        <p className="wg-route-note">{route.note}</p>
        </div>
      </div>

      <div className="wg-content">
        <aside className="wg-pages" aria-label="सभी pages के निर्देश">
          <label className="wg-search"><Search size={16} /><input value={query} onChange={event => setQuery(event.target.value)}
            placeholder="Page या काम खोजें…" aria-label="Workflow guide में खोजें" /></label>
          <p className="wg-list-label">सभी PAGES <span>{filtered.length}</span></p>
          <div className="wg-page-list">
            {filtered.map(page => <button type="button" key={page.id} aria-pressed={selected?.id === page.id}
              onClick={() => { setSelectedId(page.id); setActiveTab('overview'); }}><span className="wg-page-number">{String(workflowPages.indexOf(page) + 1).padStart(2, '0')}</span>
              <span><b>{page.title}</b></span>{page.adminOnly ? <Lock size={12} aria-label="Admin only" /> : <ArrowRight size={13} aria-hidden="true" />}
            </button>)}
            {!filtered.length && <p className="wg-no-results">इस नाम से कोई निर्देश नहीं मिला। दूसरा page या काम खोजें।</p>}
          </div>
        </aside>

        {selected ? <article className="wg-detail" aria-label={`${selected.title} के निर्देश`}>
          <div className="wg-detail-heading"><div><span className="wg-eyebrow">{selected.group}</span><h3>{selected.title}</h3></div>
            {canOpen ? <Link to={selected.path} className="btn btn-outline">Page खोलें <ArrowRight size={15} /></Link>
              : <span className="wg-access"><Lock size={14} /> {selected.adminOnly ? 'Admin का काम' : 'Page access के लिए admin से कहें'}</span>}
          </div>
          {viewOnly && <p className="wg-permission">आपके पास इस page का View Only access है। Entry भरने / बदलने के लिए उचित access वाला व्यक्ति काम करेगा।</p>}
          <div className="wg-detail-tabs" role="tablist" aria-label={`${selected.title} की guide sections`}>
            {[
              ['overview', 'जानकारी', Info], ['fields', 'क्या भरना है', FileText], ['steps', 'काम का क्रम', ListOrdered],
            ].map(([id, label, Icon]) => <button type="button" key={id} role="tab" id={`wg-tab-${id}`}
              aria-selected={activeTab === id} aria-controls={`wg-panel-${id}`} onClick={() => setActiveTab(id)}>
              <Icon size={15} />{label}
            </button>)}
          </div>
          <div className="wg-tab-content" role="tabpanel" id={`wg-panel-${activeTab}`} aria-labelledby={`wg-tab-${activeTab}`} key={`${selected.id}-${activeTab}`}>
          {activeTab === 'overview' && <>
          <div className="wg-purpose"><div><b>कब खोलें?</b><p>{selected.when}</p></div><div><b>क्या तैयार रखें?</b><p>{selected.ready}</p></div></div>
          <div className="wg-example"><b>एक आसान उदाहरण</b><p>{selected.example}</p></div>
          <div className="wg-overview-prompt"><span>Form भरने के निर्देश और काम का क्रम अलग tabs में देखें।</span><button type="button" onClick={() => setActiveTab('fields')}>क्या भरना है <ArrowRight size={14} /></button></div>
          </>}
          {activeTab === 'fields' && <>
          <h4><FileText size={17} /> किस field में क्या भरना है?</h4>
          <div className="wg-field-list">{selected.fields.map(([label, description]) => <div key={label}><b>{label}</b><p>{description}</p></div>)}</div>
          {selected.insuranceGuide && <a className="wg-insurance-link" href="/insurance-guide-demo.html" target="_blank" rel="noopener noreferrer">Insurance की हर field और भरे हुए examples की पूरी guide खोलें <ArrowRight size={16} /></a>}
          <div className="wg-overview-prompt"><span>जानकारी तैयार है? अब काम करने का क्रम देखें।</span><button type="button" onClick={() => setActiveTab('steps')}>काम का क्रम <ArrowRight size={14} /></button></div>
          </>}
          {activeTab === 'steps' && <>
          <h4><BookOpen size={17} /> अब इस क्रम में काम करें</h4>
          <ol className="wg-steps">{selected.steps.map(([title, description], index) => <li key={title}><span>{index + 1}</span><div><b>{title}</b><p>{description}</p></div></li>)}</ol>
          {selected.id === 'accident_claims' && <div className="wg-claim-stages" aria-label="Claim के चार pages">{[
            ['Claim of Accident', '/accident-claims/claim-of-accident'],
            ['Process of Claim', '/accident-claims/process-of-claim'],
            ['Claim Settlement', '/accident-claims/claim-settlement'],
            ['Claim Amount Received', '/accident-claims/claim-amount-received'],
          ].map(([label, path], i) => canOpen ? <Link key={path} to={path}>{i + 1}. {label} <ArrowRight size={14} /></Link> : <span key={path}>{i + 1}. {label}</span>)}</div>}
          </>}
          <div className="wg-result"><CheckCircle2 size={19} /><div><b>Save / submit के बाद क्या होगा?</b><p>{selected.result}</p></div></div>
          <div className="wg-next"><b>इसके बाद, जरूरत के अनुसार:</b><div>{selected.next.map(id => <button type="button" key={id} onClick={() => choosePage(id)}>{workflowPages.find(page => page.id === id).title} <ArrowRight size={14} /></button>)}</div></div>
          </div>
        </article> : <div className="wg-empty"><BookOpen size={30} /><p>निर्देश देखने के लिए search बदलें या ऊपर कोई काम चुनें।</p></div>}
      </div>
      <p className="wg-footer">यह guide पढ़ने से कोई entry save या status change नहीं होता। काम संबंधित page पर करें। Access सीमित हो तो admin से सही permission लें।</p>
    </section>
  );
}
