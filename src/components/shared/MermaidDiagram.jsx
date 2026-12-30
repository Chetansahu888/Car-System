import { useEffect, useId, useState } from 'react';
import { Maximize2, X } from 'lucide-react';

let mermaidInitPromise = null;

const loadMermaid = async () => {
  if (!mermaidInitPromise) {
    mermaidInitPromise = import('mermaid').then((mod) => {
      const mermaid = mod.default || mod;
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: 'strict',
        theme: 'base',
        flowchart: {
          useMaxWidth: true,
          htmlLabels: true,
          curve: 'basis',
          nodeSpacing: 36,
          rankSpacing: 44,
          padding: 14,
        },
        themeVariables: {
          fontFamily: "'Segoe UI', 'Nirmala UI', system-ui, sans-serif",
          fontSize: '13px',
          primaryColor: '#edf6e3',
          primaryTextColor: '#173821',
          primaryBorderColor: '#6da35b',
          secondaryColor: '#fff7e8',
          secondaryTextColor: '#5c3b0e',
          secondaryBorderColor: '#d9a455',
          tertiaryColor: '#eef5f3',
          tertiaryTextColor: '#1c443c',
          tertiaryBorderColor: '#6aa395',
          lineColor: '#4c7550',
          edgeLabelBackground: '#fbfdf8',
        },
      });
      return mermaid;
    });
  }
  return mermaidInitPromise;
};

export default function MermaidDiagram({ chart, title, caption, compact = false }) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    let active = true;
    setError('');
    setSvg('');
    if (!chart) return undefined;

    loadMermaid()
      .then(async (mermaid) => {
        const renderId = `mmd_${reactId}_${Date.now()}`;
        const result = await mermaid.render(renderId, chart);
        if (active) setSvg(result.svg);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Diagram load nahi ho paya.');
      });

    return () => { active = false; };
  }, [chart, reactId]);

  return (
    <div className={`wg-mermaid-card${compact ? ' compact' : ''}`}>
      <div className="wg-mermaid-head">
        <div>
          {title && <h4>{title}</h4>}
          {caption && <p>{caption}</p>}
        </div>
        {!compact && svg && (
          <div className="wg-mermaid-actions">
            <button type="button" className="wg-mmd-btn" onClick={() => setZoomed(true)} title="Full view">
              <Maximize2 size={13} /> Zoom
            </button>
          </div>
        )}
      </div>

      {error ? (
        <div className="wg-mermaid-error">Diagram load nahi ho paya: {error}</div>
      ) : !svg ? (
        <div className="wg-mermaid-loading">Diagram ban raha hai…</div>
      ) : (
        <div className="wg-mermaid-svg" dangerouslySetInnerHTML={{ __html: svg }} />
      )}

      {zoomed && (
        <div className="wg-mermaid-lightbox" role="dialog" aria-modal="true" onClick={() => setZoomed(false)}>
          <div className="wg-mermaid-lightbox-inner" onClick={e => e.stopPropagation()}>
            <div className="wg-mermaid-lightbox-head">
              <strong>{title || 'Workflow Diagram'}</strong>
              <button type="button" className="wg-mmd-btn" onClick={() => setZoomed(false)}>
                <X size={14} /> Close
              </button>
            </div>
            <div className="wg-mermaid-svg zoomed" dangerouslySetInnerHTML={{ __html: svg }} />
          </div>
        </div>
      )}
    </div>
  );
}
