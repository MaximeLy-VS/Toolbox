import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Download as IconDownload,
  Settings as IconSettings,
  Wand2 as IconWand,
  PenTool as IconPen,
  ChevronDown,
  RotateCcw,
  ScanText,
  Eye,
  X,
} from 'lucide-react';
import { rules } from '../typo-rules.js';

// 1. Hook personnalisé pour détecter le navigateur
const useBrowser = () => {
  const [browser, setBrowser] = useState('other');

  useEffect(() => {
    const ua = navigator.userAgent;
    if (ua.includes('Firefox')) {
      setBrowser('firefox');
    } else if (ua.includes('Edg')) {
      setBrowser('edge');
    } else if (ua.includes('Chrome')) {
      setBrowser('chrome');
    }
  }, []);

  return browser;
};

const DEFAULT_DEMO_TEXT =
  '<p><strong>Bienvenue dans le simulateur&nbsp;!</strong></p><p>Ce texte contient plein d\'erreurs: "guillemets anglais", espaces manquantes avant le point d\'interrogation?</p><p>Les unités ne sont pas chartées : le processeur tourne à 50 hz, le fichier pèse 10 ko, et l\'énergie est de 100 kwh.</p><p><br></p><p>Classement : Il est arrivé 1er devant le 2ème.</p><p><br></p><p>Les paragraphes vides sont à nettoyer.</p><p><br></p><p>Et voici un exemple d\'espace insécable&nbsp;: 100&nbsp;€.</p>';

export default function GiottoeditorApp() {
  const [activeAccordion, setActiveAccordion] = useState('installation');
  const [demoHtml, setDemoHtml] = useState(DEFAULT_DEMO_TEXT);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isNbspHighlighted, setIsNbspHighlighted] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [isToastVisible, setIsToastVisible] = useState(false);

  const [cleanStatus, setCleanStatus] = useState({
    text: '✨ Nettoyer la typo',
    bg: 'bg-[#215d85] hover:bg-[#017dbc]',
  });
  const [copyStatus, setCopyStatus] = useState({
    text: '📋 Copier le HTML',
    bg: 'bg-[#215d85] hover:bg-[#017dbc]',
  });
  const [isEditorLoaded, setIsEditorLoaded] = useState(false);

  const editorContainerRef = useRef(null);
  const editorInstanceRef = useRef(null);
  const isInitializingRef = useRef(false);
  const toastTimeoutRef = useRef(null);
  const isMouseDownOnOverlayRef = useRef(false);
  const currentBrowser = useBrowser();

  const toggleAccordion = (id) => {
    setActiveAccordion(activeAccordion === id ? null : id);
  };

  // --- NOTIFICATION TOAST ---
  const showToast = useCallback((message) => {
    setToastMessage(message);
    setIsToastVisible(true);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => {
      setIsToastVisible(false);
    }, 2200);
  }, []);

  // --- FONCTION DE NETTOYAGE (alignée sur GiottoeditorApp.user.js) ---
  const cleanHtmlContent = (rawHtml) => {
    const parser = new DOMParser();
    const doc = parser.parseFromString(rawHtml, 'text/html');

    doc.querySelectorAll('*').forEach((el) => {
      el.removeAttribute('style');
      el.removeAttribute('class');
    });

    const walkAndReplace = (node) => {
      if (node.nodeType === 3) {
        let text = node.nodeValue;
        if (!text.trim() && !text.includes('\u00A0') && !text.includes(' ')) return;

        rules.forEach((rule) => {
          const pattern = rule.regex || rule.find;
          if (pattern) {
            text = text.replace(pattern, rule.replace);
          }
        });

        if (text !== node.nodeValue && text.includes('<')) {
          const tempDiv = document.createElement('div');
          tempDiv.innerHTML = text;
          const parent = node.parentNode;
          while (tempDiv.firstChild) {
            parent.insertBefore(tempDiv.firstChild, node);
          }
          parent.removeChild(node);
        } else {
          node.nodeValue = text;
        }
      } else if (node.nodeType === 1) {
        Array.from(node.childNodes).forEach(walkAndReplace);
      }
    };

    Array.from(doc.body.childNodes).forEach(walkAndReplace);

    let finalHtml = doc.body.innerHTML;
    finalHtml = finalHtml.replace(/\u00A0/g, '&nbsp;');
    finalHtml = finalHtml.replace(/(?:&nbsp;|\s)+<\/p>/gi, '</p>');
    finalHtml = finalHtml.replace(/(?:<p>(?:<br>|&nbsp;)?<\/p>\s*)+<p>/gi, '<p style="margin-top:1rem;">');
    finalHtml = finalHtml.replace(/(?:<p>(?:<br>|&nbsp;)?<\/p>\s*)+$/gi, '');
    finalHtml = finalHtml
      .replace(/<\/p>/g, '</p>\n')
      .replace(/<\/ul>/g, '</ul>\n')
      .replace(/<\/li>/g, '</li>\n')
      .replace(/<\/tr>/g, '</tr>\n')
      .replace(/<\/td>/g, '</td>\n')
      .replace(/<\/table>/g, '</table>\n')
      .replace(/<sup>er<\/sup>/gi, 'ᵉʳ')
      .replace(/<sup>e<\/sup>/gi, 'ᵉ')
      .replace(/<sup>re<\/sup>/gi, 'ʳᵉ')
      .replace(/<sup>nd<\/sup>/gi, 'ⁿᵈ')
      .replace(/<sup>0<\/sup>/g, '⁰')
      .replace(/<sup>1<\/sup>/g, '¹')
      .replace(/<sup>2<\/sup>/g, '²')
      .replace(/<sup>3<\/sup>/g, '³')
      .replace(/<sup>4<\/sup>/g, '⁴')
      .replace(/<sup>5<\/sup>/g, '⁵')
      .replace(/<sup>6<\/sup>/g, '⁶')
      .replace(/<sup>7<\/sup>/g, '⁷')
      .replace(/<sup>8<\/sup>/g, '⁸')
      .replace(/<sup>9<\/sup>/g, '⁹')
      .replace(/<sub>0<\/sub>/g, '₀')
      .replace(/<sub>1<\/sub>/g, '₁')
      .replace(/<sub>2<\/sub>/g, '₂')
      .replace(/<sub>3<\/sub>/g, '₃')
      .replace(/<sub>4<\/sub>/g, '₄')
      .replace(/<sub>5<\/sub>/g, '₅')
      .replace(/<sub>6<\/sub>/g, '₆')
      .replace(/<sub>7<\/sub>/g, '₇')
      .replace(/<sub>8<\/sub>/g, '₈')
      .replace(/<sub>9<\/sub>/g, '₉');

    return finalHtml.trim();
  };

  // --- SURLIGNAGE DES ESPACES INSÉCABLES DANS LA DÉMO (Ctrl + Q) ---
  const getPreviewHtml = (html, highlight) => {
    if (!highlight) return html;
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const highlightTextNodes = (node) => {
      if (node.nodeType === 3 && node.nodeValue.includes('\u00A0')) {
        const parts = node.nodeValue.split('\u00A0');
        const frag = doc.createDocumentFragment();
        parts.forEach((part, index) => {
          if (part) frag.appendChild(doc.createTextNode(part));
          if (index < parts.length - 1) {
            const span = doc.createElement('span');
            span.className = 'giotto-nbsp-highlight';
            span.title = 'Espace insécable';
            span.textContent = '\u00A0';
            frag.appendChild(span);
          }
        });
        node.parentNode.replaceChild(frag, node);
      } else if (node.nodeType === 1) {
        Array.from(node.childNodes).forEach(highlightTextNodes);
      }
    };

    Array.from(doc.body.childNodes).forEach(highlightTextNodes);
    return doc.body.innerHTML;
  };

  const toggleNbspHighlight = useCallback(() => {
    setIsNbspHighlighted((prev) => {
      const next = !prev;
      showToast(
        next
          ? '👁️ Détection continue des insécables ACTIVÉE (Ctrl+Q)'
          : '🙈 Détection des insécables DÉSACTIVÉE'
      );
      return next;
    });
  }, [showToast]);

  // --- GESTION DES RACCOURCIS CLAVIER GLOBAUX ---
  useEffect(() => {
    const handleGlobalShortcuts = (event) => {
      // Échap : fermer la modale
      if (event.key === 'Escape' && isModalOpen) {
        setIsModalOpen(false);
        return;
      }

      // Ctrl + Espace : ouvrir la modale
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.code === 'Space' && !isModalOpen) {
        event.preventDefault();
        setIsModalOpen(true);
        return;
      }

      // Ctrl + Q : activer/désactiver la surbrillance des insécables
      if (event.ctrlKey && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'q') {
        event.preventDefault();
        toggleNbspHighlight();
      }
    };

    document.addEventListener('keydown', handleGlobalShortcuts);
    return () => document.removeEventListener('keydown', handleGlobalShortcuts);
  }, [isModalOpen, toggleNbspHighlight]);

  // --- INITIALISATION DE CKEDITOR 5 ---
  useEffect(() => {
    const initEditor = () => {
      if (!window.CKEDITOR || !editorContainerRef.current || isInitializingRef.current || editorInstanceRef.current) {
        return;
      }

      isInitializingRef.current = true;

      window.CKEDITOR.ClassicEditor.create(editorContainerRef.current, {
        removePlugins: [
          'RealTimeCollaborativeComments', 'RealTimeCollaborativeTrackChanges', 'RealTimeCollaborativeRevisionHistory',
          'PresenceList', 'Comments', 'TrackChanges', 'TrackChangesData', 'RevisionHistory', 'Pagination', 'WProofreader',
          'MathType', 'ExportPdf', 'ExportWord', 'ImportWord', 'FormatPainter', 'TableOfContents', 'PasteFromOfficeEnhanced',
          'CaseChange', 'Template', 'DocumentOutline', 'CKBox', 'CKFinder', 'AIAssistant', 'SlashCommand',
        ],
        toolbar: [
          'sourceEditing', '|', 'undo', 'redo', '|', 'heading', '|', 'bold', 'italic', 'underline',
          'fontColor', 'fontBackgroundColor', 'subscript', 'superscript', '|', 'link', 'bulletedList',
          'numberedList', 'blockQuote', '|', 'insertTable',
        ],
        table: {
          contentToolbar: [
            'tableColumn', 'tableRow', 'mergeTableCells',
            'tableProperties', 'tableCellProperties', 'toggleTableCaption',
          ],
        },
        htmlSupport: {
          allow: [
            { name: 'p', styles: { 'margin-top': true } },
            { name: /.*/, styles: true, classes: true },
          ],
        },
      })
        .then((editor) => {
          editorInstanceRef.current = editor;
          setIsEditorLoaded(true);
          isInitializingRef.current = false;
          editor.setData(DEFAULT_DEMO_TEXT);
        })
        .catch((error) => {
          console.error('Erreur CKEditor:', error);
          isInitializingRef.current = false;
        });
    };

    const scriptId = 'ckeditor-cdn-script';
    let script = document.getElementById(scriptId);

    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://cdn.ckeditor.com/ckeditor5/40.0.0/super-build/ckeditor.js';
      script.async = true;
      script.onload = initEditor;
      document.body.appendChild(script);
    } else if (window.CKEDITOR) {
      initEditor();
    } else {
      script.addEventListener('load', initEditor);
    }

    return () => {
      if (script) script.removeEventListener('load', initEditor);
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
      if (editorInstanceRef.current) {
        editorInstanceRef.current
          .destroy()
          .then(() => {
            editorInstanceRef.current = null;
          })
          .catch((err) => console.warn('Destruction éditeur:', err));
      }
    };
  }, []);

  // --- ACTIONS DE LA MODALE ---
  const handleClean = () => {
    if (!editorInstanceRef.current) return;
    const rawContent = editorInstanceRef.current.getData();
    const cleanedHtml = cleanHtmlContent(rawContent);
    editorInstanceRef.current.setData(cleanedHtml);
    setDemoHtml(cleanedHtml);

    setCleanStatus({ text: '✅ Typo nettoyée !', bg: 'bg-emerald-500' });
    setTimeout(() => {
      setCleanStatus({ text: '✨ Nettoyer la typo', bg: 'bg-[#215d85] hover:bg-[#017dbc]' });
    }, 2000);
  };

  const handleCopy = async () => {
    if (!editorInstanceRef.current) return;
    const content = editorInstanceRef.current.getData();
    setDemoHtml(content);

    try {
      const blob = new Blob([content], { type: 'text/html' });
      const clipboardItem = new window.ClipboardItem({ 'text/html': blob });
      await navigator.clipboard.write([clipboardItem]);

      setCopyStatus({ text: '✅ Copié ! (Faites Ctrl+V)', bg: 'bg-emerald-500' });
      setTimeout(() => {
        setCopyStatus({ text: '📋 Copier le HTML', bg: 'bg-[#215d85] hover:bg-[#017dbc]' });
        setIsModalOpen(false);
      }, 1800);
    } catch (err) {
      console.error('Erreur de copie:', err);
      setCopyStatus({ text: '❌ Erreur de copie', bg: 'bg-red-500' });
    }
  };

  const handleReset = () => {
    setDemoHtml(DEFAULT_DEMO_TEXT);
    if (editorInstanceRef.current) {
      editorInstanceRef.current.setData(DEFAULT_DEMO_TEXT);
    }
    showToast('🔄 Contenu de démonstration réinitialisé');
  };

  const AccordionItem = ({ id, title, icon: Icon, children }) => {
    const isActive = activeAccordion === id;
    return (
      <div className='bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm mb-4 transition-all'>
        <button
          onClick={() => toggleAccordion(id)}
          className='w-full p-4 flex items-center justify-between text-left focus:outline-none hover:bg-slate-50 transition-colors'
        >
          <div className='flex items-center gap-3'>
            <div
              className={`p-2 rounded-lg ${
                isActive ? 'bg-indigo-100 text-indigo-700' : 'bg-slate-100 text-slate-500'
              }`}
            >
              <Icon size={18} />
            </div>
            <span className='font-bold text-sm text-slate-800'>{title}</span>
          </div>
          <ChevronDown
            size={18}
            className={`text-slate-400 transition-transform duration-300 ${isActive ? 'rotate-180' : ''}`}
          />
        </button>
        <div
          className={`px-4 overflow-hidden transition-all duration-300 ease-in-out ${
            isActive ? 'max-h-[600px] pb-4 opacity-100' : 'max-h-0 opacity-0'
          }`}
        >
          <div className='text-sm text-slate-600 leading-relaxed pl-12'>{children}</div>
        </div>
      </div>
    );
  };

  return (
    <div>
      <style>{`
        @keyframes fadeSlideUp { from { opacity: 0; transform: translateY(15px); } to { opacity: 1; transform: translateY(0); } }
        .animate-fade-slide-up { animation: fadeSlideUp 0.5s ease-in-out forwards; }
        .mock-editor-content p { margin-bottom: 0.5em; }
        .mock-editor-content sup { vertical-align: super; font-size: smaller; }
        .ck-editor__editable_inline { min-height: 300px !important; max-height: 500px !important; overflow-y: auto; }
        .ck-source-editing-area { min-height: 300px !important; max-height: 500px !important; }
        .giotto-nbsp-highlight {
          background-color: #fde047 !important;
          border-bottom: 2px solid #eab308 !important;
          border-radius: 2px;
          display: inline;
        }
      `}</style>

      <div className='w-full max-w-7xl bg-white rounded-[2rem] shadow-2xl overflow-hidden flex flex-col lg:flex-row border border-slate-100 animate-fade-slide-up'>
        {/* --- PARTIE GAUCHE : SIMULATEUR GIOTTO --- */}
        <div className='lg:w-[45%] p-8 flex flex-col border-r border-slate-100 bg-white animate-fade-slide-up'>
          <header className='mb-3 animate-fade-slide-up'>
            <div className='flex items-center gap-4 mb-2'>
              <div className='p-3 bg-red-400 rounded-xl shadow-lg shadow-pink-100'>
                <ScanText className='text-white' size={24} />
              </div>
              <div className='flex flex-col'>
                <h1 className='text-L font-black tracking-tight text-slate-800'>Éditeur Giotto enrichi</h1>
                <p className='text-red-600 text-[10px] font-bold tracking-[0.2em]'>SCRIPT TAMPERMONKEY</p>
              </div>
            </div>
            <p className='text-slate-500 text-xs mt-4 leading-relaxed'>
              Intégrez un éditeur enrichi en modale dans Giotto pour mettre en forme et nettoyer vos contenus typographiquement.
            </p>
          </header>

          {/* --- SIMULATEUR INTERACTIF --- */}
          <div className='flex-1 flex flex-col my-2'>
            <p className='text-slate-600 text-sm my-2 leading-relaxed'>Appuyez sur <span className='bg-slate-200 font-medium px-2 py-0.5 rounded-md'>Ctrl + Q</span> pour révéler les espaces insécables.</p>
            <p className='text-slate-600 text-sm my-2 leading-relaxed'>Appuyez sur <span className='bg-slate-200 font-medium px-2 py-0.5 rounded-md'>Ctrl + Espace</span> pour ouvrir l'éditeur en modale.</p> 
            <div className='flex items-center justify-between my-3 px-1'>
              <h3 className='font-bold text-slate-800 flex items-center gap-2 text-sm'>
                <IconWand size={18} className='text-indigo-600' /> Démonstration Giotto
              </h3>
              <div className='flex items-center gap-2'>
                <button
                  onClick={toggleNbspHighlight}
                  title='Afficher/masquer les espaces insécables (Ctrl + Q)'
                  className={`flex items-center gap-1.5 text-[10px] font-bold transition-colors px-2 py-1 rounded-md border ${
                    isNbspHighlighted
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-slate-100 text-slate-600 border-transparent hover:bg-amber-50 hover:text-amber-700'
                  }`}
                >
                  <Eye size={12} /> Insécables (Ctrl+Q)
                </button>
                <button
                  onClick={handleReset}
                  className='flex items-center gap-1.5 text-[10px] font-bold text-slate-500 hover:text-indigo-600 transition-colors bg-slate-100 hover:bg-indigo-50 px-2 py-1 rounded-md'
                >
                  <RotateCcw size={12} />
                </button>
              </div>
            </div>

            {/* Zone de prévisualisation (simule l'iframe Giotto) */}
            <div className='relative flex-1 rounded-xl border border-slate-200 bg-slate-50/70 p-5 text-sm text-slate-700 leading-relaxed mock-editor-content min-h-[240px]'>
              <div
                dangerouslySetInnerHTML={{
                  __html: getPreviewHtml(demoHtml, isNbspHighlighted),
                }}
              />
            </div>

            {/* Bouton d'ouverture de la modale */}
            <button
              onClick={() => setIsModalOpen(true)}
              className='mt-4 w-full py-3 bg-[#1b547d] hover:bg-[#017dbc] text-white font-bold rounded-lg shadow-md transition-all flex items-center justify-center gap-2 text-sm hover:-translate-y-0.5'
            >
              <IconPen size={16} /> Ouvrir l'éditeur en modale
              <kbd className='ml-1 px-1.5 py-0.5 text-[10px] bg-white/20 rounded font-mono'>
                Ctrl + Espace
              </kbd>
            </button>
          </div>
        </div>

        {/* --- PARTIE DROITE : FONCTIONNEMENT & DETAILS (ACCORDÉONS) --- */}
        <div className='lg:w-[60%] p-8 bg-[#f8fafc] flex flex-col overflow-y-auto'>
          <div className='space-y-6 animate-fade-slide-up h-full pb-10'>
            <div className='flex items-center justify-between pb-4 border-b border-slate-200'>
              <span className='px-3 py-1 rounded-md text-[10px] font-black tracking-widest uppercase border bg-indigo-100 text-indigo-700 border-indigo-200'>
                Documentation
              </span>
            </div>

            <div className='pt-2'>
              <AccordionItem
                id='typo'
                title='Nettoyage Typographique ✨ et copie dans le presse-papier'
                icon={IconWand}
              >
                <p className='mb-2'>
                  Le bouton magique applique un lot de règles strictes sur le texte, vous n'avez plus qu'à le coller dans l'éditeur Giotto. Les règles appliquées sont les suivantes :
                </p>
                <ul className='list-disc space-y-2 pl-4 text-slate-500 marker:text-slate-300'>
                  <li>
                    <strong>Espaces insécables&nbsp;:</strong> ajout automatique avant les ponctuations doubles (?:!;»€%) et sécurisation des entités existantes.
                  </li>
                  <li>
                    <strong>Unités de mesure&nbsp;:</strong> harmonisation de la casse (ex: <i>kwh</i> devient <i>kWh</i>, <i>ug</i> devient <i>µg</i>, <i>hz</i> devient <i>Hz</i>).
                  </li>
                  <li>
                    <strong>Exposants&nbsp;:</strong> conversion des exposants (1er, 2ème) en Unicode pour pallier l'incompatibilité des balises HTML &lt;sup&gt; et &lt;sub&gt; sur Giotto.
                  </li>
                  <li>
                    <strong>Guillemets&nbsp;:</strong> remplace les guillemets anglais (" ") par des guillemets français (« »).
                  </li>
                  <li>
                    <strong>Paragraphes vides&nbsp;:</strong> nettoie les paragraphes vides.
                  </li>
                </ul>
                <div className='mt-3'>
                  <p className='mb-1 font-medium text-slate-700'>Deux raccourcis clavier sont disponibles :</p>
                  <ul className='list-disc space-y-2 pl-4 text-slate-500 marker:text-slate-300'>
                    <li>
                      <strong>Ctrl + Espace :</strong> faire apparaître la fenêtre de l'éditeur enrichi en modale dans Giotto.
                    </li>
                    <li>
                      <strong>Ctrl + Q :</strong> faire apparaître les espaces insécables en surbrillance.
                    </li>
                  </ul>
                </div>
              </AccordionItem>

              <AccordionItem id='installation' title="Comment l'installer ?" icon={IconSettings}>
                <ol className='list-decimal space-y-3 pl-4 marker:text-indigo-600 marker:font-bold'>
                  <li>
                    Installez l'extension <strong>Tampermonkey</strong> sur votre navigateur (Chrome, Firefox ou Edge).
                    <div className='mt-2 mb-2'>
                      <div className='flex flex-wrap gap-2'>
                        {['chrome', 'edge', 'firefox', 'safari'].map((b) => (
                          <div
                            key={b}
                            className={`inline-flex items-center rounded-lg border transition-colors overflow-hidden ${
                              currentBrowser === b
                                ? 'bg-indigo-100 border-indigo-300'
                                : 'bg-slate-100 border-transparent hover:border-indigo-100'
                            }`}
                          >
                            <button
                              onClick={() =>
                                window.open(`https://www.tampermonkey.net/index.php?browser=${b}`, '_blank')
                              }
                              className={`px-3 py-1.5 text-xs font-bold cursor-pointer capitalize ${
                                currentBrowser === b
                                  ? 'text-indigo-700'
                                  : 'text-slate-600 hover:text-indigo-600 hover:bg-indigo-50'
                              }`}
                            >
                              {b} {currentBrowser === b && '(Détecté)'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </li>
                  <li>
                    Cliquez sur le bouton «&nbsp;Installer le script&nbsp;» ci-contre.
                    <button
                      onClick={() =>
                        window.open(
                          'https://gist.github.com/MaximeLy-VS/bfac90ca5abeff18541de04ecc6843b8/raw/GiottoeditorApp.user.js',
                          '_blank'
                        )
                      }
                      className='mt-1 py-2 px-4 bg-indigo-900 hover:bg-indigo-800 text-white font-black rounded-xl shadow-xl transition-all flex items-center justify-center gap-3 text-xs uppercase tracking-widest shrink-0'
                    >
                      <IconDownload size={16} /> Installer le script
                    </button>
                  </li>
                  <li>
                    Cliquez sur <strong>Installer</strong> dans l'onglet Tampermonkey qui vient de s'ouvrir.
                  </li>
                  {(currentBrowser === 'chrome' || currentBrowser === 'edge') && (
                    <li>
                      <strong>Pour Chrome et Edge :</strong> une fois l'extension installée, accédez à la{' '}
                      <strong>page de gestion des extensions</strong> de votre navigateur pour{' '}
                      <strong>«&nbsp;Activer les scripts utilisateurs&nbsp;»</strong>&nbsp;:
                      <div className='mt-2 mb-2 flex flex-wrap gap-2'>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText('chrome://extensions/');
                            alert("Lien Chrome copié ! Ouvrez un nouvel onglet et collez-le dans la barre d'adresse.");
                          }}
                          className='inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-600 text-xs font-bold cursor-pointer'
                        >
                          Chrome
                        </button>
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText('edge://extensions/');
                            alert("Lien Edge copié ! Ouvrez un nouvel onglet et collez-le dans la barre d'adresse.");
                          }}
                          className='inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-600 text-slate-600 text-xs font-bold cursor-pointer'
                        >
                          Edge
                        </button>
                      </div>
                    </li>
                  )}
                  <li>
                    Rendez-vous sur une page d'édition Giotto : utilisez <strong>Ctrl + Espace</strong> (ou le bouton flottant en bas à droite) pour ouvrir l'éditeur, et <strong>Ctrl + Q</strong> pour afficher les espaces insécables.
                  </li>
                </ol>
              </AccordionItem>
            </div>
          </div>
        </div>
      </div>

      {/* --- MODALE CKEDITOR (identique au UserScript) --- */}
      <div
        style={{ display: isModalOpen ? 'flex' : 'none' }}
        className='fixed inset-0 z-50 bg-black/50 justify-center items-center p-4'
        onMouseDown={(e) => {
          isMouseDownOnOverlayRef.current = e.target === e.currentTarget;
        }}
        onMouseUp={(e) => {
          if (isMouseDownOnOverlayRef.current && e.target === e.currentTarget) {
            if (!window.getSelection().toString()) {
              setIsModalOpen(false);
            }
          }
          isMouseDownOnOverlayRef.current = false;
        }}
      >
        <div className='bg-white w-full max-w-4xl rounded-xl flex flex-col overflow-hidden shadow-2xl'>
          <div className='px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex justify-between items-center'>
            <h3 className='font-bold text-slate-800 text-base'>Éditeur Avancé &amp; Nettoyeur</h3>
            <button
              onClick={() => setIsModalOpen(false)}
              className='text-slate-400 hover:text-slate-700 transition-colors p-1'
              title='Fermer (Échap)'
            >
              <X size={20} />
            </button>
          </div>

          <div className='p-0'>
            {!isEditorLoaded && (
              <div className='p-8 text-center text-slate-400 text-sm'>Chargement de l'éditeur...</div>
            )}
            <div ref={editorContainerRef} />
          </div>

          <div className='px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-3'>
            <button
              onClick={handleClean}
              disabled={!isEditorLoaded}
              className={`px-4 py-2 ${cleanStatus.bg} text-white font-bold rounded-md text-xs transition-colors disabled:opacity-50 cursor-pointer`}
            >
              {cleanStatus.text}
            </button>
            <button
              onClick={handleCopy}
              disabled={!isEditorLoaded}
              className={`px-4 py-2 ${copyStatus.bg} text-white font-bold rounded-md text-xs transition-colors disabled:opacity-50 cursor-pointer`}
            >
              {copyStatus.text}
            </button>
          </div>
        </div>
      </div>

      {/* --- TOAST DE NOTIFICATION --- */}
      <div
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 bg-slate-800 text-white px-4 py-2 rounded-full text-xs font-bold shadow-lg z-[60] pointer-events-none transition-all duration-200 ${
          isToastVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4'
        }`}
      >
        {toastMessage}
      </div>
    </div>
  );
}