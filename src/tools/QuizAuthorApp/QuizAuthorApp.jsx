import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  FileText, Check, AlertCircle, Download, UploadCloud, Trash2, Plus, Copy,
  GripVertical, ChevronRight, ChevronLeft, ChevronDown, CheckCircle2, AlertTriangle,
  Info, RotateCcw, Bookmark, ListChecks, Settings, FileCode2, Pencil, X, Wand2, Undo2, Loader2,
} from 'lucide-react';
import { applyGrepRules } from '../typo-rules.js';

import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy, useSortable
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { createPortal } from 'react-dom';

// Ajustez le chemin relatif selon l'emplacement de QuizAuthorApp.jsx dans votre arborescence
import gabaritWord from '../Quiz_app/DA-WB_Gabarit.docx?url';

// ============================================================================
// CONSTANTES & CONFIGURATIONS
// ============================================================================

const STORAGE_KEY = 'quiz_author_app_backup_v1';
const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W14_NS = 'http://schemas.microsoft.com/office/word/2010/wordml';

// --- CHARGEUR CDN PARTAGÉ POUR CKEDITOR 5 SUPER-BUILD ---
let ckeditorLoadPromise = null;

const loadCKEditorCDN = () => {
  if (window.CKEDITOR?.ClassicEditor && window.CKEDITOR?.BalloonEditor) {
    return Promise.resolve(window.CKEDITOR);
  }
  if (ckeditorLoadPromise) return ckeditorLoadPromise;

  ckeditorLoadPromise = new Promise((resolve, reject) => {
    const scriptId = 'ckeditor-cdn-script';
    let script = document.getElementById(scriptId);

    if (!script) {
      script = document.createElement('script');
      script.id = scriptId;
      script.src = 'https://cdn.ckeditor.com/ckeditor5/40.0.0/super-build/ckeditor.js';
      script.async = true;
      script.onload = () => resolve(window.CKEDITOR);
      script.onerror = (err) => {
        ckeditorLoadPromise = null;
        reject(err);
      };
      document.body.appendChild(script);
    } else {
      script.addEventListener('load', () => resolve(window.CKEDITOR), { once: true });
      script.addEventListener('error', reject, { once: true });
    }
  });

  return ckeditorLoadPromise;
};

const CK_REMOVE_PLUGINS = [
  'RealTimeCollaborativeComments', 'RealTimeCollaborativeTrackChanges', 'RealTimeCollaborativeRevisionHistory',
  'PresenceList', 'Comments', 'TrackChanges', 'TrackChangesData', 'RevisionHistory', 'Pagination', 'WProofreader',
  'MathType', 'ExportPdf', 'ExportWord', 'ImportWord', 'FormatPainter', 'TableOfContents', 'PasteFromOfficeEnhanced',
  'CaseChange', 'Template', 'DocumentOutline', 'CKBox', 'CKFinder', 'AIAssistant', 'SlashCommand', 'EasyImage'
];

const CK_HTML_SUPPORT = {
  allow: [{ name: 'span', classes: ['typo-highlight'] }]
};

const CK_CONFIG_FULL = {
  removePlugins: CK_REMOVE_PLUGINS,
  htmlSupport: CK_HTML_SUPPORT,
  toolbar: [
    'bold', 'italic', 'underline', 'subscript', 'superscript', '|',
    'bulletedList', 'numberedList', '|',
    'insertTable', '|',
    'undo', 'redo'
  ],
  table: {
    contentToolbar: ['tableColumn', 'tableRow', 'mergeTableCells']
  }
};

const CK_CONFIG_SIMPLE = {
  removePlugins: CK_REMOVE_PLUGINS,
  htmlSupport: CK_HTML_SUPPORT,
  toolbar: ['bold', 'italic', 'underline', 'subscript', 'superscript', '|', 'undo', 'redo']
};

// --- WRAPPER REACT POUR CKEDITOR SUPER-BUILD ---
function RichTextEditor({ data = '', config = CK_CONFIG_FULL, variant = 'classic', placeholder = '', onChange }) {
  const containerRef = useRef(null);
  const editorRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const initialDataRef = useRef(data);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
  if (editorRef.current && data !== editorRef.current.getData()) {
    editorRef.current.setData(data || '');
  }
}, [data]);

  useEffect(() => {
    let isCancelled = false;

    loadCKEditorCDN()
      .then((CKEDITOR) => {
        if (isCancelled || !containerRef.current) return null;
        const EditorClass = variant === 'balloon' ? CKEDITOR.BalloonEditor : CKEDITOR.ClassicEditor;
        return EditorClass.create(containerRef.current, {
          ...config,
          placeholder,
          initialData: initialDataRef.current || ''
        });
      })
      .then((editor) => {
        if (!editor) return;
        if (isCancelled) {
          editor.destroy().catch(() => {});
          return;
        }
        editorRef.current = editor;
        editor.model.document.on('change:data', () => {
          onChangeRef.current?.(editor.getData());
        });
      })
      .catch((err) => console.error('Erreur initialisation CKEditor:', err));

    return () => {
      isCancelled = true;
      if (editorRef.current) {
        const instance = editorRef.current;
        editorRef.current = null;
        instance.destroy().catch(() => {});
      }
    };
  }, [config, variant, placeholder]);

  return (
    <div
      ref={containerRef}
      className={
        variant === 'balloon'
          ? 'ck-balloon-cell bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs text-slate-800 focus-within:border-indigo-400 focus-within:ring-2 focus-within:ring-indigo-100 transition-all'
          : ''
      }
    />
  );
}

const ACQUISITION_LEVELS = ['', 'Connaissance', 'Compréhension', 'Application', 'Analyse'];

const AUTO_MALUS_OPTIONS = [
  { value: 20, label: 'environ -20%', zone: 'Encouragement', color: 'bg-emerald-400', desc: "La sélection de réponses fausses nuit légèrement à la qualité de réponse. L'intention est d'encourager à répondre tout en évitant que l'apprenant ait la totalité des points s'il coche au hasard." },
  { value: 25, label: 'environ -25%', zone: 'Encouragement', color: 'bg-emerald-400', desc: "La sélection de réponses fausses nuit légèrement à la qualité de réponse. L'intention est d'encourager à répondre tout en évitant que l'apprenant ait la totalité des points s'il coche au hasard." },
  { value: 30, label: 'environ -30%', zone: 'Encouragement', color: 'bg-emerald-400', desc: "La sélection de réponses fausses nuit légèrement à la qualité de réponse. L'intention est d'encourager à répondre tout en évitant que l'apprenant ait la totalité des points s'il coche au hasard." },
  { value: 33.33333, label: 'environ -33.3%', zone: 'Encouragement', color: 'bg-emerald-400', desc: "La sélection de réponses fausses nuit légèrement à la qualité de réponse. L'intention est d'encourager à répondre tout en évitant que l'apprenant ait la totalité des points s'il coche au hasard." },
  { value: 40, label: 'environ -40%', zone: 'Encouragement', color: 'bg-emerald-400', desc: "La sélection de réponses fausses nuit légèrement à la qualité de réponse. L'intention est d'encourager à répondre tout en évitant que l'apprenant ait la totalité des points s'il coche au hasard." },
  { value: 50, label: 'environ -50%', zone: 'Encouragement', color: 'bg-emerald-400', desc: "La sélection de réponses fausses nuit légèrement à la qualité de réponse. L'intention est d'encourager à répondre tout en évitant que l'apprenant ait la totalité des points s'il coche au hasard." },
  { value: 60, label: 'environ -60%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 66.66667, label: 'environ -66.6%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 70, label: 'environ -70%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 75, label: 'environ -75%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 80, label: 'environ -80%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 83.33333, label: 'environ -83.3%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 90, label: 'environ -90%', zone: 'Valorisation', color: 'bg-blue-400', desc: "La sélection de propositions fausses nuit à la qualité de la réponse, mais ne l'annule pas totalement. Le fait de répondre est valorisé." },
  { value: 100, label: 'environ -100%', zone: 'Exigence', color: 'bg-amber-400', desc: "La qualité de réponse est altérée au prorata du nombre de propositions fausses sélectionnées (Le total est égal à 100%)." },
  { value: 'SOLIDARITE', label: '-100%/réponse fausse', zone: 'Solidarité', color: 'bg-red-400', desc: "La qualité de la réponse n'admet aucune proposition fausse. Chaque mauvaise réponse retire 100% des points (réponses solidaires)." }
];

const DEFAULT_META = {
  quizId: '',
  sequenceTitle: '',
  objectives: [''],
  estimatedTime: '',
  material: 'Aucun',
  instructions: `Ce quiz est composé de <span data-var="nb-questions" contenteditable="false" class="font-bold text-indigo-600">1 question (vrai/faux, à choix multiples ou à réponse unique) classée par mission et par fiche ressource</span>. Prenez le temps de lire chaque énoncé attentivement. Certaines questions peuvent proposer plusieurs bonnes réponses : dans ce cas, cochez toutes les réponses exactes. Un malus sera appliqué aux réponses fausses que vous aurez sélectionnées. Vous pouvez recommencer ce quiz autant de fois que nécessaire pour consolider vos acquis. <br/><strong>Cette auto-évaluation ne donne pas lieu à une remontée de note.</strong>`,
  malusChoice: '-12.5',
  autoMalusIndex: 1,
  feedbackMode: 'general' // 'general' | 'differentiated'
};

const createEmptyQuestion = () => ({
  id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  itemType: 'question',
  objective: '',
  acquisitionLevel: '',
  isRandom: false,
  isEssential: false,
  points: 1,
  qType: 'QCU', // 'QCU' | 'QCM' | 'TF'
  shuffleAnswers: true,
  statement: '',
  support: '',
  propositions: [
    { id: `p_${Date.now()}_1`, text: '', isCorrect: true },
    { id: `p_${Date.now()}_2`, text: '', isCorrect: false },
    { id: `p_${Date.now()}_3`, text: '', isCorrect: false },
    { id: `p_${Date.now()}_4`, text: '', isCorrect: false }
  ],
  fGeneral: '',
  fCorrect: '',
  fPartial: '',
  fIncorrect: ''
});

const createEmptyMission = (index = 1) => ({
  id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
  itemType: 'mission',
  title: `SPX / Mission ${index}`
});

// ============================================================================
// UTILITAIRES MÉTIER (HTML, PONDÉRATION, VALIDATION, JSZIP)
// ============================================================================

const stripHtml = (html) => {
  if (!html) return '';
  // Ajoute un espace après les balises de bloc/saut de ligne pour éviter de coller deux mots
  const spaced = html.replace(/(<\/(?:p|div|li|tr|td|th|h[1-6])>|<br\s*\/?>)/gi, '$1 ');
  const doc = new DOMParser().parseFromString(spaced, 'text/html');
  return (doc.body.textContent || '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const escapeXML = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const loadJSZip = async () => {
  if (window.JSZip) return window.JSZip;
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    script.onload = () => resolve(window.JSZip);
    script.onerror = reject;
    document.head.appendChild(script);
  });
};

/** Calcule les pourcentages Moodle pour chaque proposition (identique à QuizApp.jsx) */
const computePropositionWeights = (question, malusChoice, autoMalusIndex) => {
  const { qType, propositions } = question;
  if (qType === 'TF' || qType === 'QCU') {
    return propositions.map((p) => (p.isCorrect ? '100' : '0'));
  }

  // QCM
  const nbBonnes = propositions.filter((p) => p.isCorrect).length;
  const nbMauvaises = propositions.length - nbBonnes;

  let scorePositif = '0';
  if (nbBonnes === 1) scorePositif = '100';
  else if (nbBonnes === 2) scorePositif = '50';
  else if (nbBonnes === 3) scorePositif = '33.33333';
  else if (nbBonnes === 4) scorePositif = '25';
  else if (nbBonnes === 5) scorePositif = '20';
  else if (nbBonnes === 6) scorePositif = '16.66667';
  else if (nbBonnes > 0) scorePositif = (100 / nbBonnes).toFixed(5).replace('.00000', '');

  let scoreNegatif = '0';
  if (nbMauvaises > 0) {
    if (malusChoice === 'auto') {
      const autoOpt = AUTO_MALUS_OPTIONS[autoMalusIndex] || AUTO_MALUS_OPTIONS[1];
      if (autoOpt.value === 'SOLIDARITE') {
        scoreNegatif = '-100';
      } else {
        const allowedMoodleValues = [
          { num: 100, str: '100' }, { num: 90, str: '90' }, { num: 80.33333, str: '80.33333' },
          { num: 80, str: '80' }, { num: 75, str: '75' }, { num: 70, str: '70' },
          { num: 66.66667, str: '66.66667' }, { num: 60, str: '60' }, { num: 50, str: '50' },
          { num: 40, str: '40' }, { num: 33.33333, str: '33.33333' }, { num: 30, str: '30' },
          { num: 25, str: '25' }, { num: 20, str: '20' }, { num: 16.66667, str: '16.66667' },
          { num: 14.28571, str: '14.28571' }, { num: 12.5, str: '12.5' }, { num: 11.11111, str: '11.11111' },
          { num: 10, str: '10' }, { num: 5, str: '5' }
        ];
        const target = parseFloat(autoOpt.value);
        if (target === 100) {
          let bestV = null;
          let maxTotal = -1;
          for (const v of allowedMoodleValues) {
            const total = v.num * nbMauvaises;
            if (total <= 100.01 && total > maxTotal) {
              maxTotal = total;
              bestV = v.str;
            }
          }
          scoreNegatif = '-' + (bestV || '5');
        } else {
          let minBound = 0;
          let maxBound = 100;
          if (target >= 60 && target <= 90) { minBound = 60; maxBound = 90; }
          else if (target >= 20 && target <= 50) { minBound = 20; maxBound = 50; }

          let validOptions = allowedMoodleValues.filter(
            (v) => v.num * nbMauvaises >= minBound - 0.01 && v.num * nbMauvaises <= maxBound + 0.01
          );
          if (validOptions.length === 0) {
            validOptions = allowedMoodleValues.filter((v) => v.num * nbMauvaises <= 100.01);
          }
          if (validOptions.length === 0) {
            scoreNegatif = '-5';
          } else {
            let bestV = null;
            let minDiff = Infinity;
            for (const v of validOptions) {
              const diff = Math.abs(v.num * nbMauvaises - target);
              if (diff < minDiff) {
                minDiff = diff;
                bestV = v.str;
              }
            }
            scoreNegatif = '-' + bestV;
          }
        }
      }
    } else {
      scoreNegatif = malusChoice;
    }
  }

  return propositions.map((p) => (p.isCorrect ? scorePositif : scoreNegatif));
};

/** Vérifie la complétude d'une question */
const validateQuestion = (q) => {
  const issues = [];
  if (!stripHtml(q.statement)) issues.push('Énoncé manquant');
  const filledProps = q.propositions.filter((p) => stripHtml(p.text).length > 0);
  if (filledProps.length < 2) issues.push('Minimum 2 propositions renseignées');
  const correctProps = q.propositions.filter((p) => p.isCorrect && stripHtml(p.text).length > 0);
  if (correctProps.length === 0) issues.push('Aucune bonne réponse sélectionnée');
  return { isValid: issues.length === 0, issues };
};

/** Applique applyGrepRules uniquement aux nœuds texte du HTML (préserve les balises CKEditor) */
const stripTypo = (str) =>
  str ? str.replace(/<span class="typo-highlight"[^>]*>([\s\S]*?)<\/span>/gi, '$1') : '';

const computeDiff = (oldStr, newStr) => {
  if (oldStr === newStr || !oldStr || !newStr) return escapeXML(newStr || '');

  let start = 0;
  while (start < oldStr.length && start < newStr.length && oldStr[start] === newStr[start]) start++;
  let endOld = oldStr.length - 1;
  let endNew = newStr.length - 1;
  while (endOld >= start && endNew >= start && oldStr[endOld] === newStr[endNew]) {
    endOld--;
    endNew--;
  }

  const prefix = escapeXML(oldStr.substring(0, start));
  const suffix = escapeXML(oldStr.substring(endOld + 1));
  const midOld = oldStr.substring(start, endOld + 1);
  const midNew = newStr.substring(start, endNew + 1);

  let midHtml = '';
  if (midOld.length < 1500 && midNew.length < 1500) {
    const matrix = Array(midOld.length + 1)
      .fill(null)
      .map(() => Array(midNew.length + 1).fill(0));

    for (let i = 1; i <= midOld.length; i++) {
      for (let j = 1; j <= midNew.length; j++) {
        if (midOld[i - 1] === midNew[j - 1]) matrix[i][j] = matrix[i - 1][j - 1] + 1;
        else matrix[i][j] = Math.max(matrix[i - 1][j], matrix[i][j - 1]);
      }
    }

    let i = midOld.length;
    let j = midNew.length;
    const diff = [];
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && midOld[i - 1] === midNew[j - 1]) {
        diff.push({ type: 'equal', value: midOld[i - 1] });
        i--;
        j--;
      } else if (j > 0 && (i === 0 || matrix[i][j - 1] >= matrix[i - 1][j])) {
        diff.push({ type: 'insert', value: midNew[j - 1] });
        j--;
      } else {
        i--;
      }
    }
    diff.reverse();

    let currentType = null;
    let currentBuffer = '';
    const flush = () => {
      if (!currentBuffer) return;
      const safe = escapeXML(currentBuffer);
      midHtml +=
        currentType === 'insert'
          ? `<span class="typo-highlight">${safe}</span>`
          : safe;
      currentBuffer = '';
    };

    diff.forEach((op) => {
      if (op.type !== currentType) {
        flush();
        currentType = op.type;
      }
      currentBuffer += op.value;
    });
    flush();
  } else {
    midHtml = `<span class="typo-highlight">${escapeXML(midNew)}</span>`;
  }

  return prefix + midHtml + suffix;
};

const applyGrepToHtml = (html) => {
  if (!html || !html.trim()) return { html, changed: false };
  const cleanHtml = stripTypo(html);
  const doc = new DOMParser().parseFromString(`<div>${cleanHtml}</div>`, 'text/html');
  const root = doc.body.firstChild;
  let changed = false;

  const walkTextNodes = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const original = child.textContent;
        if (!original) return;

        const corrected = applyGrepRules(original).replace(/&nbsp;|&#160;/gi, '\u00A0');
        if (corrected !== original) {
          changed = true;
          const diffHtml = computeDiff(original, corrected);
          const temp = doc.createElement('span');
          temp.innerHTML = diffHtml;
          while (temp.firstChild) {
            node.insertBefore(temp.firstChild, child);
          }
          node.removeChild(child);
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        walkTextNodes(child);
      }
    });
  };

  walkTextNodes(root);
  return { html: root.innerHTML, changed };
};

const looksLikeCompleteSentence = (text) => {
  // 1. Négation verbale (quasi-certitude d'un verbe conjugué)
  if (/\b(ne|n')\s*\S+\s+(pas|plus|jamais|rien|aucun)/i.test(text)) return true;

  // 2. Pronoms sujets et présentatifs
  if (/\b(il|elle|ils|elles|on|cela|ceci|c’est|c'est|ce\s+sont)\b/i.test(text)) return true;

  // 3. Auxiliaires et verbes conjugués fréquents en QCM
  if (
    /\b(est|sont|était|étaient|sera|seront|a|ont|avait|implpique|impliquent|répond|répondent|avaient|aura|auront|peut|peuvent|doit|doivent|fait|font|va|vont|donne|donnent|permet|permettent|contient|contiennent|représente|représentent|correspond|correspondent|semble|semblent|manque|manquent|favorise|favorisent|entraîne|exerce|exercent|stimule|stimulent|entraînent|provoque|provoquent|évite|évitent|augmente|augmentent|diminue|diminuent|nécessite|nécessitent|constitue|constituent|concerne|concernent|présente|présentent|assure|assurent|apporte|apportent|couvre|couvrent)\b/i.test(
      text
    )
  ) {
    return true;
  }

  return false;
};

const hasSuperfluousPeriod = (text) => {
  const clean = text.trim();
  // Ignore les propositions longues (>= 80 caractères)
  if (clean.length >= 60) {
    return false;
  }
  // Ignore les fins de phrases à compléter (commençant par une minuscule)
  if (/^[«"'(\s]*[a-zà-öø-ÿœæ]/.test(clean)) {
    return false;
  }
  // Doit finir par un point simple (pas "..." ni "etc." / "ex.")
  if (!/\.$/.test(clean) || /\.{2,}$/.test(clean) || /\b(etc|ex|cf)\.$/i.test(clean)) {
    return false;
  }
  return !looksLikeCompleteSentence(clean);
};

/** Contrôle éditorial non-bloquant : doublons exacts, cohérence typo, feedback vide */
const auditQuestionEditorial = (q, feedbackMode) => {
  const warnings = [];
  const texts = q.propositions.map((p) => stripHtml(p.text)).filter(Boolean);

  // 1. Doublons exacts de propositions
  const seen = new Set();
  let hasDuplicate = false;
  texts.forEach((t) => {
    const key = t.toLowerCase();
    if (seen.has(key)) hasDuplicate = true;
    seen.add(key);
  });
  if (hasDuplicate) {
    warnings.push('Doublon exact détecté dans les propositions');
  }

  // 2. Cohérence typographique (majuscule initiale & ponctuation finale)
  if (q.qType !== 'TF' && texts.length >= 2) {
    const firstLetters = texts
      .map((t) => t.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/)?.[0])
      .filter(Boolean);
    const hasUpper = firstLetters.some((c) => c === c.toUpperCase() && c !== c.toLowerCase());
    const hasLower = firstLetters.some((c) => c === c.toLowerCase() && c !== c.toUpperCase());
    if (hasUpper && hasLower) {
      warnings.push('Incohérence de casse (majuscule/minuscule en début de proposition)');
    }

    const endsWithPeriod = texts.map((t) => /\.$/.test(t));
    if (endsWithPeriod.some(Boolean) && endsWithPeriod.some((v) => !v)) {
      warnings.push('Ponctuation finale incohérente (point final présent sur certaines propositions seulement)');
    }
  }
  // 3. Cohérence typographique (ponctuation finale sur groupe nominal ou phrase non conjuguée) 
  const superfluousPeriodCount = texts.filter((t) => hasSuperfluousPeriod(t)).length;
    if (superfluousPeriodCount > 0) {
      warnings.push(
        `Point final potentiellement superflu sur ${superfluousPeriodCount} proposition${
          superfluousPeriodCount > 1 ? 's' : ''
        } (groupe nominal ou phrase non conjuguée)`
      );
    }

  // 3. Feedback vide (non-bloquant)
  if (feedbackMode === 'general') {
    if (!stripHtml(q.fGeneral)) warnings.push(`Feedback général (Explication) vide`);
  } else {
    if (!stripHtml(q.fCorrect) || !stripHtml(q.fIncorrect)) {
      warnings.push('Un ou plusieurs feedbacks différenciés sont vides');
    }
  }

  return warnings;
};

// ============================================================================
// UTILITAIRES OOXML (MANIPULATION DE DA-WB_Gabarit.docx)
// ============================================================================

const getRawWordText = (node) => {
  if (!node) return '';
  const tNodes = node.getElementsByTagName('w:t');
  let str = '';
  for (let i = 0; i < tNodes.length; i++) str += tNodes[i].textContent;
  return str;
};

  /** Convertit une cellule Word (<w:tc>) en HTML compatible CKEditor (paragraphes, listes, gras/italique) */
  const wordCellToHtml = (cellNode) => {
    if (!cellNode) return '';

    const renderRuns = (pNode) => {
      let html = '';
      Array.from(pNode.childNodes).forEach((child) => {
        if (child.nodeName !== 'w:r') return;
        const rPr = child.getElementsByTagName('w:rPr')[0];
        const hasTag = (tag) => {
          const el = rPr?.getElementsByTagName(tag)[0];
          if (!el) return false;
          const val = el.getAttribute('w:val');
          return val !== '0' && val !== 'false' && val !== 'none';
        };

        let runText = '';
        Array.from(child.childNodes).forEach((rc) => {
          if (rc.nodeName === 'w:t') runText += escapeXML(rc.textContent);
          else if (rc.nodeName === 'w:br') runText += '<br/>';
          else if (rc.nodeName === 'w:tab') runText += ' ';
        });
        if (!runText) return;

        const vertAlign = rPr?.getElementsByTagName('w:vertAlign')[0]?.getAttribute('w:val');
        if (vertAlign === 'superscript') runText = `<sup>${runText}</sup>`;
        else if (vertAlign === 'subscript') runText = `<sub>${runText}</sub>`;
        if (hasTag('w:u')) runText = `<u>${runText}</u>`;
        if (hasTag('w:i')) runText = `<em>${runText}</em>`;
        if (hasTag('w:b')) runText = `<strong>${runText}</strong>`;

        html += runText;
      });
      return html;
    };

    const paragraphs = Array.from(cellNode.childNodes).filter((n) => n.nodeName === 'w:p');
    let out = '';
    let inList = false;

    paragraphs.forEach((p) => {
      const rawText = getRawWordText(p).trim();
      if (!rawText) return;

      const pPr = p.getElementsByTagName('w:pPr')[0];
      const hasWordList = !!pPr?.getElementsByTagName('w:numPr')[0];
      const hasManualBullet = /^[-–—•]\s+/.test(rawText);
      const isListItem = hasWordList || hasManualBullet;

      let innerHtml = renderRuns(p).trim();
      if (!hasWordList && hasManualBullet) {
        innerHtml = innerHtml.replace(/^[-–—•]\s+/, '');
      }

      if (isListItem) {
        if (!inList) {
          out += '<ul>';
          inList = true;
        }
        out += `<li>${innerHtml}</li>`;
      } else {
        if (inList) {
          out += '</ul>';
          inList = false;
        }
        out += `<p>${innerHtml}</p>`;
      }
    });

    if (inList) out += '</ul>';
    return out;
  };

const setWordCheckbox = (xmlDoc, containerNode, index, isChecked) => {
  const val = isChecked ? '1' : '0';
  const legacyBoxes = containerNode.getElementsByTagName('w:checkBox');
  if (legacyBoxes.length > index) {
    const cb = legacyBoxes[index];
    ['w:default', 'w:checked'].forEach((tag) => {
      let node = cb.getElementsByTagName(tag)[0];
      if (!node) {
        node = xmlDoc.createElementNS(W_NS, tag);
        cb.appendChild(node);
      }
      node.setAttribute('w:val', val);
    });
    return;
  }

  const sdts = Array.from(containerNode.getElementsByTagName('w:sdt')).filter(
    (s) => s.getElementsByTagName('w14:checkbox').length > 0
  );
  if (sdts.length > index) {
    const sdt = sdts[index];
    const cb = sdt.getElementsByTagName('w14:checkbox')[0];
    let checkedNode = cb.getElementsByTagName('w14:checked')[0];
    if (!checkedNode) {
      checkedNode = xmlDoc.createElementNS(W14_NS, 'w14:checked');
      cb.appendChild(checkedNode);
    }
    checkedNode.setAttribute('w14:val', val);
    const content = sdt.getElementsByTagName('w:sdtContent')[0];
    if (content) {
      const t = content.getElementsByTagName('w:t')[0];
      if (t) t.textContent = isChecked ? '☒' : '☐';
    }
  }
};

/** Lit l'état d'une case à cocher Word (classique w:checkBox, moderne w14:checked, ou symbole texte) */
const isWordCheckboxChecked = (cellNode) => {
  if (!cellNode) return false;

  // 1. Cases à cocher classiques Word (w:checkBox -> w:checked ou w:default)
  const checkBoxes = cellNode.getElementsByTagName('w:checkBox');
  if (checkBoxes.length > 0) {
    const checkedTag = checkBoxes[0].getElementsByTagName('w:checked')[0];
    const defaultTag = checkBoxes[0].getElementsByTagName('w:default')[0];
    if (checkedTag) {
      const val = checkedTag.getAttribute('w:val');
      if (val === null || val === '1' || val === 'true') return true;
    } else if (defaultTag) {
      const val = defaultTag.getAttribute('w:val');
      if (val === null || val === '1' || val === 'true') return true;
    }
  }

  // 2. Cases à cocher modernes Word (w14:checked)
  const modernCheckBoxes = cellNode.getElementsByTagName('w14:checked');
  if (modernCheckBoxes.length > 0) {
    const val = modernCheckBoxes[0].getAttribute('w14:val');
    if (val === null || val === '1' || val === 'true') return true;
  }

  // 3. Repli texte (x, [x], ☑, ☒)
  const rawText = getRawWordText(cellNode).trim();
  const lowText = rawText.toLowerCase();
  if (lowText === 'x' || lowText === '[x]' || rawText.includes('☑') || rawText.includes('☒')) {
    return true;
  }

  return false;
};

const deduplicateWordIds = (node, idCounter) => {
  const bookmarkMap = new Map();
  Array.from(node.getElementsByTagName('w:bookmarkStart')).forEach((bm) => {
    const oldId = bm.getAttribute('w:id');
    const newId = String(idCounter.current++);
    bookmarkMap.set(oldId, newId);
    bm.setAttribute('w:id', newId);
    bm.setAttribute('w:name', `CB_${newId}`);
  });
  Array.from(node.getElementsByTagName('w:bookmarkEnd')).forEach((bm) => {
    const oldId = bm.getAttribute('w:id');
    if (bookmarkMap.has(oldId)) bm.setAttribute('w:id', bookmarkMap.get(oldId));
  });
  Array.from(node.getElementsByTagName('w:ffData')).forEach((ff) => {
    const nameNode = ff.getElementsByTagName('w:name')[0];
    if (nameNode) nameNode.setAttribute('w:val', `Case_${idCounter.current++}`);
  });
  Array.from(node.getElementsByTagName('w:sdtPr')).forEach((pr) => {
    const idNode = pr.getElementsByTagName('w:id')[0];
    if (idNode) idNode.setAttribute('w:val', String(100000 + idCounter.current++));
  });
};

const createWordRun = (xmlDoc, text, style = {}, baseRPr = null) => {
  const r = xmlDoc.createElementNS(W_NS, 'w:r');
  const rPr = baseRPr ? baseRPr.cloneNode(true) : xmlDoc.createElementNS(W_NS, 'w:rPr');

  const existingColor = rPr.getElementsByTagName('w:color')[0];
  if (existingColor) rPr.removeChild(existingColor);
  const colorNode = xmlDoc.createElementNS(W_NS, 'w:color');
  colorNode.setAttribute('w:val', style.color || '000000');
  rPr.appendChild(colorNode);

  if (style.bold && !rPr.getElementsByTagName('w:b')[0]) {
    rPr.appendChild(xmlDoc.createElementNS(W_NS, 'w:b'));
  }
  if (style.italics && !rPr.getElementsByTagName('w:i')[0]) {
    rPr.appendChild(xmlDoc.createElementNS(W_NS, 'w:i'));
  }
  if (style.underline && !rPr.getElementsByTagName('w:u')[0]) {
    const u = xmlDoc.createElementNS(W_NS, 'w:u');
    u.setAttribute('w:val', 'single');
    rPr.appendChild(u);
  }
  if (style.sup || style.sub) {
    const va = xmlDoc.createElementNS(W_NS, 'w:vertAlign');
    va.setAttribute('w:val', style.sup ? 'superscript' : 'subscript');
    rPr.appendChild(va);
  }

  r.appendChild(rPr);
  const t = xmlDoc.createElementNS(W_NS, 'w:t');
  t.setAttribute('xml:space', 'preserve');
  t.textContent = text;
  r.appendChild(t);
  return r;
};

const setCellPlainText = (xmlDoc, cellNode, text, style = {}) => {
  if (!cellNode) return;
  const firstP = cellNode.getElementsByTagName('w:p')[0];
  const pPrTemplate = firstP?.getElementsByTagName('w:pPr')[0]?.cloneNode(true) || null;
  const rPrTemplate = firstP?.getElementsByTagName('w:rPr')[0]?.cloneNode(true) || null;

  Array.from(cellNode.childNodes).forEach((child) => {
    if (child.nodeName !== 'w:tcPr') cellNode.removeChild(child);
  });

  const p = xmlDoc.createElementNS(W_NS, 'w:p');
  if (pPrTemplate) p.appendChild(pPrTemplate);
  p.appendChild(createWordRun(xmlDoc, text, style, rPrTemplate));
  cellNode.appendChild(p);
};

const setCellBullets = (xmlDoc, cellNode, items, bulletNumId) => {
  if (!cellNode) return;
  const firstP = cellNode.getElementsByTagName('w:p')[0];
  const pPrTemplate = firstP?.getElementsByTagName('w:pPr')[0]?.cloneNode(true) || null;
  const rPrTemplate = firstP?.getElementsByTagName('w:rPr')[0]?.cloneNode(true) || null;

  Array.from(cellNode.childNodes).forEach((child) => {
    if (child.nodeName !== 'w:tcPr') cellNode.removeChild(child);
  });

  const validItems = items.map((s) => s.trim()).filter(Boolean);
  if (validItems.length === 0) {
    const p = xmlDoc.createElementNS(W_NS, 'w:p');
    if (pPrTemplate) p.appendChild(pPrTemplate);
    cellNode.appendChild(p);
    return;
  }

  validItems.forEach((itemText) => {
    const p = xmlDoc.createElementNS(W_NS, 'w:p');
    const pPr = pPrTemplate ? pPrTemplate.cloneNode(true) : xmlDoc.createElementNS(W_NS, 'w:pPr');
    if (bulletNumId) {
      const existingNum = pPr.getElementsByTagName('w:numPr')[0];
      if (existingNum) pPr.removeChild(existingNum);
      const numPr = xmlDoc.createElementNS(W_NS, 'w:numPr');
      const ilvl = xmlDoc.createElementNS(W_NS, 'w:ilvl');
      ilvl.setAttribute('w:val', '0');
      const numId = xmlDoc.createElementNS(W_NS, 'w:numId');
      numId.setAttribute('w:val', bulletNumId);
      numPr.appendChild(ilvl);
      numPr.appendChild(numId);
      pPr.appendChild(numPr);
    }
    p.appendChild(pPr);
    const prefix = bulletNumId ? '' : '• ';
    p.appendChild(createWordRun(xmlDoc, prefix + itemText, {}, rPrTemplate));
    cellNode.appendChild(p);
  });
};

const setCellHtml = (xmlDoc, cellNode, html, bulletNumId = null) => {
  if (!cellNode) return;
  const firstP = cellNode.getElementsByTagName('w:p')[0];
  const pPrTemplate = firstP?.getElementsByTagName('w:pPr')[0]?.cloneNode(true) || null;
  const rPrTemplate = firstP?.getElementsByTagName('w:rPr')[0]?.cloneNode(true) || null;

  Array.from(cellNode.childNodes).forEach((child) => {
    if (child.nodeName !== 'w:tcPr') cellNode.removeChild(child);
  });

  if (!html || !html.trim()) {
    const emptyP = xmlDoc.createElementNS(W_NS, 'w:p');
    if (pPrTemplate) emptyP.appendChild(pPrTemplate.cloneNode(true));
    cellNode.appendChild(emptyP);
    return;
  }

  const parsedHtml = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = parsedHtml.body.firstChild;

  const appendInlineRuns = (htmlNode, targetP, style = {}) => {
    htmlNode.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = child.textContent.replace(/\s+/g, ' ');
        if (txt) targetP.appendChild(createWordRun(xmlDoc, txt, style, rPrTemplate));
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      const tag = child.tagName.toLowerCase();
      if (tag === 'br') {
        const r = xmlDoc.createElementNS(W_NS, 'w:r');
        r.appendChild(xmlDoc.createElementNS(W_NS, 'w:br'));
        targetP.appendChild(r);
        return;
      }

      const nextStyle = { ...style };
      if (tag === 'b' || tag === 'strong') nextStyle.bold = true;
      if (tag === 'i' || tag === 'em') nextStyle.italics = true;
      if (tag === 'u') nextStyle.underline = true;
      if (tag === 'sup') nextStyle.sup = true;
      if (tag === 'sub') nextStyle.sub = true;
      appendInlineRuns(child, targetP, nextStyle);
    });
  };

  let currentP = null;
  const ensureParagraph = () => {
    if (!currentP) {
      currentP = xmlDoc.createElementNS(W_NS, 'w:p');
      if (pPrTemplate) currentP.appendChild(pPrTemplate.cloneNode(true));
      cellNode.appendChild(currentP);
    }
    return currentP;
  };
  const closeParagraph = () => { currentP = null; };

  const walk = (container) => {
    container.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        if (child.textContent.trim()) {
          appendInlineRuns({ childNodes: [child] }, ensureParagraph());
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;
      const tag = child.tagName.toLowerCase();

      if (tag === 'ul' || tag === 'ol') {
        closeParagraph();
        Array.from(child.children)
          .filter((li) => li.tagName.toLowerCase() === 'li')
          .forEach((li) => {
            const p = xmlDoc.createElementNS(W_NS, 'w:p');
            const pPr = pPrTemplate ? pPrTemplate.cloneNode(true) : xmlDoc.createElementNS(W_NS, 'w:pPr');
            if (bulletNumId) {
              const numPr = xmlDoc.createElementNS(W_NS, 'w:numPr');
              const ilvl = xmlDoc.createElementNS(W_NS, 'w:ilvl');
              ilvl.setAttribute('w:val', '0');
              const numId = xmlDoc.createElementNS(W_NS, 'w:numId');
              numId.setAttribute('w:val', bulletNumId);
              numPr.appendChild(ilvl);
              numPr.appendChild(numId);
              pPr.appendChild(numPr);
            }
            p.appendChild(pPr);
            if (!bulletNumId) p.appendChild(createWordRun(xmlDoc, '• ', {}, rPrTemplate));
            appendInlineRuns(li, p);
            cellNode.appendChild(p);
          });
        return;
      }

      if (tag === 'figure' && child.classList.contains('table')) {
        const innerTable = child.querySelector('table');
        if (innerTable) {
          walk({ childNodes: [innerTable] });
          return;
        }
      }

      if (tag === 'table') {
        closeParagraph();
        const tbl = xmlDoc.createElementNS(W_NS, 'w:tbl');
        const tblPr = xmlDoc.createElementNS(W_NS, 'w:tblPr');
        const borders = xmlDoc.createElementNS(W_NS, 'w:tblBorders');
        ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].forEach((side) => {
          const b = xmlDoc.createElementNS(W_NS, `w:${side}`);
          b.setAttribute('w:val', 'single');
          b.setAttribute('w:sz', '4');
          b.setAttribute('w:color', 'CBD5E1');
          borders.appendChild(b);
        });
        tblPr.appendChild(borders);
        tbl.appendChild(tblPr);

        Array.from(child.querySelectorAll('tr')).forEach((tr) => {
          const wTr = xmlDoc.createElementNS(W_NS, 'w:tr');
          Array.from(tr.children)
            .filter((c) => ['td', 'th'].includes(c.tagName.toLowerCase()))
            .forEach((td) => {
              const wTc = xmlDoc.createElementNS(W_NS, 'w:tc');
              const p = xmlDoc.createElementNS(W_NS, 'w:p');
              appendInlineRuns(td, p, { bold: td.tagName.toLowerCase() === 'th' });
              wTc.appendChild(p);
              wTr.appendChild(wTc);
            });
          if (wTr.childNodes.length > 0) tbl.appendChild(wTr);
        });
        cellNode.appendChild(tbl);
        return;
      }

      if (tag === 'p' || tag === 'div') {
        closeParagraph();
        const hasBlocks = Array.from(child.children).some((c) =>
          ['p', 'div', 'ul', 'ol', 'table', 'figure'].includes(c.tagName.toLowerCase())
        );
        if (hasBlocks) {
          walk(child);
        } else {
          const p = ensureParagraph();
          appendInlineRuns(child, p);
          closeParagraph();
        }
        return;
      }

      appendInlineRuns({ childNodes: [child] }, ensureParagraph());
    });
  };

  walk(root);

  if (!cellNode.lastChild || cellNode.lastChild.nodeName !== 'w:p') {
    cellNode.appendChild(xmlDoc.createElementNS(W_NS, 'w:p'));
  }
};

// ============================================================================
// COMPOSANT ITEM SORTABLE (PANNEAU GAUCHE ÉTAPE 2) + TOOLTIP 2 SEC
// ============================================================================

function SortableListItem({
  item, questionNumber, quizId, isSelected, onSelect, onDuplicate, onDelete, onRename, points
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const [showTooltip, setShowTooltip] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftTitle, setDraftTitle] = useState(item.title || '');
  const hoverTimerRef = useRef(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    zIndex: isDragging ? 50 : 'auto',
    position: 'relative',
  };

  const cardRef = useRef(null);
    const [tooltipPos, setTooltipPos] = useState(null);

    const handleMouseEnter = () => {
    if (item.itemType !== 'question') return;
    hoverTimerRef.current = setTimeout(() => {
        if (cardRef.current) {
        const rect = cardRef.current.getBoundingClientRect();
        setTooltipPos({
            bottom: window.innerHeight - rect.top + 8,
            left: rect.left + 12,
            width: Math.max(rect.width - 24, 240)
        });
        }
        setShowTooltip(true);
    }, 1500);
    };

  const handleMouseLeave = () => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setShowTooltip(false);
  };

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    };
  }, []);

if (item.itemType === 'mission') {
    const commitRename = () => {
      const cleaned = draftTitle.trim();
      onRename(item.id, cleaned || 'Mission sans titre');
      setIsEditing(false);
    };

    const cancelRename = () => {
      setDraftTitle(item.title || '');
      setIsEditing(false);
    };

    return (
      <div
        ref={setNodeRef}
        style={style}
        className="group flex items-center gap-2 p-2.5 rounded-xl border bg-slate-700 border-slate-600 text-slate-100 hover:bg-slate-800 transition-all mt-3"
      >
        <div
          {...attributes}
          {...listeners}
          className="cursor-grab active:cursor-grabbing p-1 text-slate-400 hover:text-white shrink-0"
        >
          <GripVertical size={15} />
        </div>
        <Bookmark size={14} className="text-blue-400 shrink-0" />

        {isEditing ? (
          <input
            type="text"
            autoFocus
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') cancelRename();
            }}
            className="flex-1 min-w-0 bg-slate-900 text-white text-xs font-bold px-2 py-1 rounded-md border border-indigo-400 focus:outline-none"
          />
        ) : (
          <span
            onDoubleClick={() => {
              setDraftTitle(item.title || '');
              setIsEditing(true);
            }}
            className="text-xs font-black truncate flex-1 select-none"
          >
            {item.title || 'Mission sans titre'}
          </span>
        )}

        <div className="flex items-center gap-0.5 shrink-0">
          {isEditing ? (
            <button
              onMouseDown={(e) => e.preventDefault()} // Évite que onBlur ne se déclenche avant le clic
              onClick={commitRename}
              title="Valider"
              className="text-emerald-400 hover:text-emerald-300 p-1"
            >
              <Check size={14} />
            </button>
          ) : (
            <button
              onClick={() => {
                setDraftTitle(item.title || '');
                setIsEditing(true);
              }}
              title="Renommer la mission"
              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-blue-300 p-1 transition-opacity"
            >
              <Pencil size={13} />
            </button>
          )}
          <button
            onClick={() => onDelete(item.id)}
            title="Supprimer la mission"
            className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-400 p-1 transition-opacity"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    );
  }

  const { isValid } = validateQuestion(item);
  const code = `${quizId || 'QUIZ'}_Q${String(questionNumber).padStart(3, '0')}`;
  const previewText = stripHtml(item.statement) || 'Aucun énoncé saisi pour le moment.';

  return (
    <div
      ref={(node) => {
        setNodeRef(node);
        cardRef.current = node;
     }}
      style={style}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={() => onSelect(item.id)}
      className={`group relative flex items-center gap-2 p-2.5 rounded-xl border transition-all cursor-pointer ${
        isSelected
          ? 'bg-blue-50 border-blue-400 shadow-sm ring-2 ring-blue-100'
          : 'bg-white border-slate-200 hover:border-blue-300'
      }`}
    >
      {/* Tooltip décalé au-dessus après 2 secondes */}
      {showTooltip && tooltipPos && createPortal(
        <div
            style={{
            position: 'fixed',
            bottom: tooltipPos.bottom,
            left: tooltipPos.left,
            width: tooltipPos.width
            }}
            className="z-[9999] p-3 bg-slate-900 text-white text-xs rounded-xl shadow-xl pointer-events-none animate-fade-in"
        >
            <p className="font-black text-[10px] uppercase tracking-widest text-blue-300 mb-1">
            Aperçu — Question {questionNumber}
            </p>
            <p className="line-clamp-3 leading-relaxed text-slate-200">{previewText}</p>
        </div>,
        document.body
      )}

      <div {...attributes} {...listeners} className="cursor-grab active:cursor-grabbing p-1 text-slate-300 hover:text-slate-600">
        <GripVertical size={15} />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={`text-xs font-black ${item.isEssential ? 'text-red-600' : 'text-slate-800'}`}>
            Q{questionNumber}
          </span>
          <span className="text-[10px] w-[35%] mr-[17%] font-mono text-slate-400 truncate [direction:rtl] text-left"><span className="[direction:ltr] [unicode-bidi:bidi-override]">{code}</span></span>
          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-bold text-slate-600">
            {item.qType === 'TF' ? 'V/F' : item.qType}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9px] font-bold text-slate-600">
            {points} pt{points > 1 ? 's' : ''}
          </span>
        </div>
        <p className="text-[11px] text-slate-500 truncate mt-0.5">{previewText}</p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {confirmDelete ? (
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
            <button
                onClick={() => onDelete(item.id)}
                className="px-2 py-1 bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase rounded-lg shadow-sm transition-colors"
            >
                Supprimer
            </button>
            <button
                onClick={() => setConfirmDelete(false)}
                title="Annuler"
                className="p-1 bg-slate-100 hover:bg-slate-200 text-slate-500 rounded-lg transition-colors"
            >
                <X size={13} />
            </button>
            </div>
        ) : (
            <>
            {isValid ? (
                <CheckCircle2 size={16} className="text-emerald-500" title="Question complète et valide" />
            ) : (
                <AlertCircle size={16} className="text-amber-400" title="Question incomplète" />
            )}
            <button
                onClick={(e) => { e.stopPropagation(); onDuplicate(item.id); }}
                title="Dupliquer"
                className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-blue-600 p-1 transition-opacity"
            >
                <Copy size={13} />
            </button>
            <button
                onClick={(e) => { e.stopPropagation(); setConfirmDelete(true); }}
                title="Supprimer"
                className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-red-500 p-1 transition-opacity"
            >
                <Trash2 size={13} />
            </button>
            </>
        )}
        </div>
    </div>
  );
}

// ============================================================================
// COMPOSANT PRINCIPAL : QuizAuthorApp
// ============================================================================

export default function QuizAuthorApp() {
  const [step, setStep] = useState(1); // 1 | 2 | 3 | 4
  const [meta, setMeta] = useState(DEFAULT_META);
  const [items, setItems] = useState([createEmptyMission(1), createEmptyQuestion()]);
  const [selectedId, setSelectedId] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null); // { type: 'success'|'error', text: '' }
  const [pendingBackup, setPendingBackup] = useState(null);
  const [isSavingDocx, setIsSavingDocx] = useState(false);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  const isFirstRenderRef = useRef(true);

  const importInputRef = useRef(null);
  const fileHandleRef = useRef(null);
  const [grepCount, setGrepCount] = useState(null); // null | nombre de modifs
  const grepTimerRef = useRef(null);
  const [showAdvancedMeta, setShowAdvancedMeta] = useState(false);

// Réinitialise le bouton si l'auteur change de question
useEffect(() => {
  setGrepCount(null);
  if (grepTimerRef.current) clearTimeout(grepTimerRef.current);
}, [selectedId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // Sélection initiale de la première question
  useEffect(() => {
    if (!selectedId && items.length > 0) {
      const firstQ = items.find((i) => i.itemType === 'question') || null;
    if (firstQ) setSelectedId(firstQ.id);
    }
  }, [items, selectedId]);

    // 1. Lecture unique au montage (sans jamais écraser)
    useEffect(() => {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.items?.length > 0) {
            setPendingBackup(parsed);
        }
        }
    } catch {
        // Ignore si JSON corrompu
    }
    }, []);

    // 2. Sauvegarde automatique bloquée au 1er rendu et tant que la bannière est affichée
    useEffect(() => {
    if (isFirstRenderRef.current) {
        isFirstRenderRef.current = false;
        return;
    }
    if (pendingBackup) return;

    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ meta, items, updatedAt: Date.now() }));
    } catch {
        // Ignore si quota dépassé
    }
    }, [meta, items, pendingBackup]);

    const restoreBackup = () => {
    if (!pendingBackup) return;
    setMeta({ ...DEFAULT_META, ...pendingBackup.meta });
    setItems(pendingBackup.items);
    const firstQ = pendingBackup.items.find((i) => i.itemType === 'question') || null;
    setSelectedId(firstQ?.id || null);
    setPendingBackup(null);
    setStatusMessage({ type: 'success', text: 'Session précédente restaurée avec succès.' });
    };

    const ignoreBackup = () => {
    setPendingBackup(null);
    localStorage.removeItem(STORAGE_KEY);
    };

    // Avertissement non-enregistré : passe à true dès que l'auteur modifie le quiz (après le montage initial)
    useEffect(() => {
      if (isFirstRenderRef.current || pendingBackup) return;
      setHasUnsavedChanges(true);
    }, [meta, items]);

    useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (!hasUnsavedChanges) return;
      e.preventDefault();
      e.returnValue = ''; // Requis par Chrome/Edge pour afficher la boîte de confirmation native
    };

      window.addEventListener('beforeunload', handleBeforeUnload);
      return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [hasUnsavedChanges]);

  const resetAll = () => {
    if (!window.confirm('Réinitialiser tout le quiz ? Les données non exportées seront perdues.')) return;
    const freshMission = createEmptyMission(1);
    const freshQuestion = createEmptyQuestion();
    setMeta(DEFAULT_META);
    setItems([freshMission, freshQuestion]);
    setSelectedId(freshQuestion.id);
    setStep(1);
    localStorage.removeItem(STORAGE_KEY);
    setPendingBackup(null);
    setStatusMessage(null);
    fileHandleRef.current = null;
    setHasUnsavedChanges(false);
  };

  // Historique d'annulation / rétablissement (undo/redo)
  const MAX_HISTORY = 3;
    const [history, setHistory] = useState([]); // [{ items, selectedId, label }]

    const pushHistory = (label = 'Action') => {
    setHistory((prev) => [
        ...prev.slice(-(MAX_HISTORY - 1)),
        { items, selectedId, label }
    ]);
    };

    const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setItems(previous.items);
    setSelectedId(previous.selectedId);
    setHistory((prev) => prev.slice(0, -1));
    };

    // Ctrl+Z / Cmd+Z pour annuler, sauf si l'auteur est en train de taper dans un champ texte ou CKEditor
    useEffect(() => {
    const onKeyDown = (e) => {
        // Détecte Ctrl+Z (Windows/Linux) ou Cmd+Z (Mac), sans Shift (pour ne pas intercepter Ctrl+Shift+Z)
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const el = document.activeElement;
        const isEditingText =
            el &&
            (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.isContentEditable ||
            el.closest?.('.ck-editor__editable'));

        // Si l'auteur est en train de taper dans un champ ou dans CKEditor, on laisse l'annulation native agir
        if (isEditingText) return;

        if (history.length > 0) {
            e.preventDefault();
            handleUndo();
        }      
        }
    };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}, [history]);

    // Ctrl+S / Cmd+S pour enregistrer 
    useEffect(() => {
      const onSaveKeyDown = (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault(); // Bloque le "Enregistrer la page" du navigateur
          handleExportDocxRef.current();
        }
      };

  window.addEventListener('keydown', onSaveKeyDown);
  return () => window.removeEventListener('keydown', onSaveKeyDown);
}, []);

  // Liste des questions uniquement + numérotation dynamique
  const questionsOnly = useMemo(() => items.filter((i) => i.itemType === 'question'), [items]);
  const questionNumberMap = useMemo(() => {
    const map = {};
    let idx = 1;
    items.forEach((it) => {
      if (it.itemType === 'question') map[it.id] = idx++;
    });
    return map;
  }, [items]);

  const totalPoints = useMemo(
    () => questionsOnly.reduce((sum, q) => sum + (Number(q.points) || 0), 0),
    [questionsOnly]
  );
  const totalRandom = useMemo(
    () => questionsOnly.filter((q) => q.isRandom).length,
    [questionsOnly]
  );

// Variable pour mettre à jour le nombre de questions dans les instructions
    useEffect(() => {
    const count = questionsOnly.length;
    const label = `${count} question${count > 1 ? 's' : ''} (vrai/faux, à choix multiples ou à réponse unique) classée${count > 1 ? 's' : ''} par mission et par fiche ressource`;

    setMeta((prev) => {
        const updated = prev.instructions.replace(
        /(<span[^>]*data-var="nb-questions"[^>]*>)[\s\S]*?(<\/span>)/gi,
        `$1${label}$2`
        );
        return updated === prev.instructions ? prev : { ...prev, instructions: updated };
    });
    }, [questionsOnly.length]);

  const selectedItem = items.find((i) => i.id === selectedId && i.itemType === 'question') || null;

  // --- MUTATIONS DES ITEMS ---
  const updateItem = (id, patch) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const addQuestion = () => {
    const newQ = createEmptyQuestion();
    setItems((prev) => [...prev, newQ]);
    setSelectedId(newQ.id);
  };

  const addMission = () => {
    const missionCount = items.filter((i) => i.itemType === 'mission').length;
    const newM = createEmptyMission(missionCount + 1);
    setItems((prev) => [...prev, newM]);
  };

  const duplicateQuestion = (id) => {
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return;
    const orig = items[idx];
    const copy = {
      ...orig,
      id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      propositions: orig.propositions.map((p, i) => ({
        ...p,
        id: `p_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`
      }))
    };
    const next = [...items];
    next.splice(idx + 1, 0, copy);
    setItems(next);
    setSelectedId(copy.id);
  };

  const deleteItem = (id) => {
    pushHistory('Suppression');
    setItems((prev) => {
        const next = prev.filter((i) => i.id !== id);
        if (selectedId === id) {
        const fallback = next.find((i) => i.itemType === 'question') || null;
        setSelectedId(fallback?.id || null);
        }
        return next;
    });
  };

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      pushHistory('Déplacement');
      setItems((prev) => {
        const oldIdx = prev.findIndex((i) => i.id === active.id);
        const newIdx = prev.findIndex((i) => i.id === over.id);
        return arrayMove(prev, oldIdx, newIdx);
      });
    }
  };

  // --- GESTION TYPE DE QUESTION & PROPOSITIONS (avec sauvegarde des propositions des QCU/QCM) ---
  const handleQuestionTypeChange = (q, newType) => {
    if (newType === q.qType) return;
    pushHistory('Changement de type');

    if (newType === 'TF') {
      updateItem(q.id, {
        qType: 'TF',
        savedPropositions: q.propositions,
        savedShuffleAnswers: q.shuffleAnswers,
        shuffleAnswers: false,
        propositions: [
          { id: `p_${Date.now()}_t`, text: 'Vrai', isCorrect: true },
          { id: `p_${Date.now()}_f`, text: 'Faux', isCorrect: false }
        ]
      });
    } else if (newType === 'QCU') {
      const baseProps =
        q.qType === 'TF'
          ? q.savedPropositions?.length >= 2
            ? q.savedPropositions
            : [
                { id: `p_${Date.now()}_1`, text: '', isCorrect: true },
                { id: `p_${Date.now()}_2`, text: '', isCorrect: false }
              ]
          : q.propositions;

      const firstCorrectIdx = baseProps.findIndex((x) => x.isCorrect);
      const props = baseProps.map((p, i) => ({
        ...p,
        isCorrect: i === (firstCorrectIdx >= 0 ? firstCorrectIdx : 0)
      }));

      updateItem(q.id, {
        qType: 'QCU',
        propositions: props,
        ...(q.qType === 'TF' && { shuffleAnswers: q.savedShuffleAnswers ?? true })
      });
    } else {
      const props =
        q.qType === 'TF'
          ? q.savedPropositions?.length >= 2
            ? q.savedPropositions
            : [
                { id: `p_${Date.now()}_1`, text: '', isCorrect: true },
                { id: `p_${Date.now()}_2`, text: '', isCorrect: false }
              ]
          : q.propositions;

      updateItem(q.id, {
        qType: 'QCM',
        propositions: props,
        ...(q.qType === 'TF' && { shuffleAnswers: q.savedShuffleAnswers ?? true })
      });
    }
  };

  // Outil d'application des règles GREP avec surbrillance des changements dans l'éditeur
    const handleMagicGrep = (q) => {
    let changeCount = 0;

    const resStmt = applyGrepToHtml(q.statement);
    if (resStmt.changed) changeCount++;

    const nextProps = q.propositions.map((p) => {
        if (q.qType === 'TF') return p;
        const res = applyGrepToHtml(p.text);
        if (res.changed) changeCount++;
        return { ...p, text: res.html };
    });

    const resFGen = applyGrepToHtml(q.fGeneral);
    if (resFGen.changed) changeCount++;
    const resFCor = applyGrepToHtml(q.fCorrect);
    if (resFCor.changed) changeCount++;
    const resFPar = applyGrepToHtml(q.fPartial);
    if (resFPar.changed) changeCount++;
    const resFInc = applyGrepToHtml(q.fIncorrect);
    if (resFInc.changed) changeCount++;

    if (changeCount > 0) {
        pushHistory('Typo GREP');
        updateItem(q.id, {
        statement: resStmt.html,
        propositions: nextProps,
        fGeneral: resFGen.html,
        fCorrect: resFCor.html,
        fPartial: resFPar.html,
        fIncorrect: resFInc.html
        });
    }

    setGrepCount(changeCount);
    if (grepTimerRef.current) clearTimeout(grepTimerRef.current);
    grepTimerRef.current = setTimeout(() => setGrepCount(null), 2500);
    };

  // ============================================================================
  // IMPORT (.docx OU .xml)
  // ============================================================================

  const handleImportFile = async (file) => {
    if (!file) return;
    setStatusMessage(null);
    fileHandleRef.current = null;
    const name = file.name.toLowerCase();

    try {
      if (name.endsWith('.xml')) {
        const text = await file.text();
        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(text, 'text/xml');
        if (xmlDoc.querySelector('parsererror')) throw new Error('Fichier XML mal formé.');

        const qNodes = Array.from(xmlDoc.getElementsByTagName('question'));
        const importedItems = [];
        let detectedQuizId = '';
        let hasDifferentiated = false;

        qNodes.forEach((qNode, idx) => {
          const type = qNode.getAttribute('type');
          if (type === 'category') {
            const catText = qNode.querySelector('category > text')?.textContent?.trim() || '';
            if (!detectedQuizId && catText && !catText.includes('/')) detectedQuizId = catText.slice(0, 30);
            return;
          }
          if (type !== 'multichoice' && type !== 'truefalse') return;

          const qText = qNode.querySelector('questiontext > text')?.textContent?.trim() || '';
          const fGeneral = qNode.querySelector('generalfeedback > text')?.textContent?.trim() || '';
          const fCorrect = qNode.querySelector('correctfeedback > text')?.textContent?.trim() || '';
          const fPartial = qNode.querySelector('partiallycorrectfeedback > text')?.textContent?.trim() || '';
          const fIncorrect = qNode.querySelector('incorrectfeedback > text')?.textContent?.trim() || '';
          const points = Number(qNode.querySelector('defaultgrade')?.textContent || '1') || 1;
          const shuffleRaw = (qNode.querySelector('shuffleanswers')?.textContent || '').toLowerCase();

          if (
            (fCorrect && stripHtml(fCorrect) !== 'Votre réponse est correcte.') ||
            (fIncorrect && stripHtml(fIncorrect) !== 'Votre réponse est incorrecte.')
          ) {
            hasDifferentiated = true;
          }

          let qType = 'QCU';
          if (type === 'truefalse') qType = 'TF';
          else {
            const single = (qNode.querySelector('single')?.textContent || 'true').toLowerCase() === 'true';
            qType = single ? 'QCU' : 'QCM';
          }
          

          const answers = Array.from(qNode.getElementsByTagName('answer')).map((ans, aIdx) => {
            const frac = Number(ans.getAttribute('fraction') || '0');
            let ansText = ans.querySelector('text')?.textContent?.trim() || '';
            if (qType === 'TF') {
              if (ansText.toLowerCase() === 'true') ansText = 'Vrai';
              if (ansText.toLowerCase() === 'false') ansText = 'Faux';
            }
            return {
              id: `p_imp_${idx}_${aIdx}`,
              text: ansText,
              isCorrect: frac > 0
            };
          });

          importedItems.push({
            ...createEmptyQuestion(),
            id: `q_imp_${Date.now()}_${idx}`,
            points,
            qType,
            shuffleAnswers: qType === 'TF' ? false : shuffleRaw === 'true' || shuffleRaw === '1',
            statement: qText,
            propositions: answers.length >= 2 ? answers : createEmptyQuestion().propositions,
            fGeneral,
            fCorrect: stripHtml(fCorrect) === 'Votre réponse est correcte.' ? '' : fCorrect,
            fPartial: stripHtml(fPartial) === 'Votre réponse est partiellement correcte.' ? '' : fPartial,
            fIncorrect: stripHtml(fIncorrect) === 'Votre réponse est incorrecte.' ? '' : fIncorrect
          });
        });

        if (importedItems.length === 0) throw new Error('Aucune question compatible trouvée dans le XML.');
        setMeta((prev) => ({
          ...prev,
          quizId: detectedQuizId || prev.quizId,
          feedbackMode: hasDifferentiated ? 'differentiated' : 'general'
        }));
        setItems(importedItems);
        setSelectedId(importedItems[0].id);
        setStatusMessage({ type: 'success', text: `${importedItems.length} question(s) importée(s) depuis le fichier XML.` });
      } else if (name.endsWith('.docx')) {
        const JSZip = await loadJSZip();
        const zip = await JSZip.loadAsync(file);
        const docXmlStr = await zip.file('word/document.xml')?.async('text');
        if (!docXmlStr) throw new Error('Fichier Word invalide.');

        const xmlDoc = new DOMParser().parseFromString(docXmlStr, 'text/xml');
        const tables = Array.from(xmlDoc.getElementsByTagName('w:tbl'));
        const importedItems = [];
        let hasDifferentiated = false;

        // Extraction Section A (1er tableau)
        if (tables[0]) {
          const rowsA = Array.from(tables[0].getElementsByTagName('w:tr'));
          const newMeta = { ...meta };
          rowsA.forEach((tr) => {
            const cells = tr.getElementsByTagName('w:tc');
            if (cells.length < 2) return;
            const label = getRawWordText(cells[0]).toLowerCase();
            const val = getRawWordText(cells[1]).trim();
            if (label.includes('séquence')) newMeta.sequenceTitle = val;
            else if (label.includes('temps')) newMeta.estimatedTime = val.replace(/[^\d]/g, '');
            else if (label.includes('matériel')) newMeta.material = val || 'Aucun';
            else if (label.includes('consignes')) newMeta.instructions = val || DEFAULT_META.instructions;
            else if (label.includes('objectifs')) {
              const ps = Array.from(cells[1].getElementsByTagName('w:p'))
                .map((p) => getRawWordText(p).replace(/^[•\-]\s*/, '').trim())
                .filter((t) => t && !t.startsWith('[Les objectifs'));
              if (ps.length > 0) newMeta.objectives = ps;
            }
          });
          setMeta(newMeta);
        }

        // Extraction Section C (parcours chronologique : Titre 3 juste avant Q1 + Questions)
        const body = xmlDoc.getElementsByTagName('w:body')[0];
        let qIdx = 0;
        let pendingMission = null;

        if (body) {
          Array.from(body.childNodes).forEach((node, nIdx) => {
            // 1. PARAGRAPHES : détection des Titres de niveau 3
            if (node.nodeName === 'w:p') {
              const pText = getRawWordText(node).trim();
              if (!pText) return;

              const pStyle = node.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
              const isHeading3 = /^(titre\s*3|heading\s*3)$/i.test(pStyle);

              if (isHeading3) {
                const missionObj = {
                  ...createEmptyMission(),
                  id: `m_docx_${Date.now()}_${nIdx}`,
                  title: pText
                };

                if (qIdx === 0) {
                  // Avant la 1re question : on ne garde que le dernier Titre 3 rencontré
                  pendingMission = missionObj;
                } else {
                  importedItems.push(missionObj);
                }
              }
              return;
            }

            // 2. TABLEAUX : détection des tableaux de questions
            if (node.nodeName === 'w:tbl') {
              const rows = Array.from(node.getElementsByTagName('w:tr'));
              const c0 = rows[0]?.getElementsByTagName('w:tc')[0];
              const isQuestionTable = rows.length >= 7 && getRawWordText(c0).toLowerCase().includes('code');

              if (!isQuestionTable) {
                // Tableau des Sections A ou B : on ignore tout Titre 3 qui le précédait
                pendingMission = null;
                return;
              }

              // Juste avant la 1re question, on injecte le Titre 3 qui la précède (s'il existe)
              if (qIdx === 0 && pendingMission) {
                importedItems.push(pendingMission);
                pendingMission = null;
              }

              qIdx += 1;

              const objective = getRawWordText(rows[1]?.getElementsByTagName('w:tc')[1]).trim();
              const points = Number(getRawWordText(rows[1]?.getElementsByTagName('w:tc')[3]).replace(',', '.')) || 1;
              const statement = wordCellToHtml(rows[3]?.getElementsByTagName('w:tc')[1]);
              const support = getRawWordText(rows[4]?.getElementsByTagName('w:tc')[1]).trim();

              // Mélange des propositions (Ligne 3, dernière cellule)
              const row2Cells = rows[2]?.getElementsByTagName('w:tc');
              const shuffleCell = row2Cells?.length >= 2 ? row2Cells[row2Cells.length - 1] : null;
              const shuffleAnswers = shuffleCell ? isWordCheckboxChecked(shuffleCell) : true;

              let feedbackIdx = -1;
              for (let r = rows.length - 1; r >= 5; r--) {
                if (getRawWordText(rows[r].getElementsByTagName('w:tc')[0]).toLowerCase().includes('feedback')) {
                  feedbackIdx = r;
                  break;
                }
              }
              if (feedbackIdx === -1) feedbackIdx = rows.length - 1;
              
              // Import des propositions
              const props = [];
              for (let r = 6; r < feedbackIdx; r++) {
                const cells = rows[r].getElementsByTagName('w:tc');
                if (cells.length < 2) continue;
              const text = wordCellToHtml(cells[1]);
              const frac = Number(getRawWordText(cells[2] || cells[1]).replace(',', '.')) || 0;
              const isChecked = isWordCheckboxChecked(cells[0]) || frac > 0;
              if (stripHtml(text)) props.push({ id: `p_w_${qIdx}_${r}`, text, isCorrect: isChecked });
              }

              const nbCorrect = props.filter((p) => p.isCorrect).length;
              const isTF = props.length === 2 && props.some((p) => p.text.toLowerCase() === 'vrai');
              const qType = isTF ? 'TF' : nbCorrect > 1 ? 'QCM' : 'QCU';

              let fGeneral = '';
              let fCorrect = '';
              let fPartial = '';
              let fIncorrect = '';
              
              for (let r = feedbackIdx; r < rows.length; r++) {
                const cells = rows[r].getElementsByTagName('w:tc');
                if (cells.length >= 3) {
                  const lbl = getRawWordText(cells[1]).toLowerCase();
                  const val = wordCellToHtml(cells[2]);
                  if (!stripHtml(val)) continue;

                  if (lbl.includes('partiel')) { fPartial = val; hasDifferentiated = true; }
                  else if (lbl.includes('incorrect')) { fIncorrect = val; hasDifferentiated = true; }
                  else if (lbl.includes('correct')) { fCorrect = val; hasDifferentiated = true; }
                  else fGeneral = fGeneral ? `${fGeneral}${val}` : val;
                }
              }

              importedItems.push({
                ...createEmptyQuestion(),
                id: `q_docx_${Date.now()}_${qIdx}`,
                objective,
                points,
                qType,
                shuffleAnswers: qType === 'TF' ? false : shuffleAnswers,
                statement: statement ? `${statement}` : '',
                support,
                propositions: props.length >= 2 ? props : createEmptyQuestion().propositions,
                fGeneral: fGeneral ? `${fGeneral}` : '',
                fCorrect: fCorrect ? `${fCorrect}` : '',
                fPartial: fPartial ? `${fPartial}` : '',
                fIncorrect: fIncorrect ? `${fIncorrect}` : ''
              });
            }
          });
        }

        const importedQuestions = importedItems.filter((i) => i.itemType === 'question');
        if (importedQuestions.length === 0) throw new Error('Aucun tableau de question détecté dans ce .docx.');
        if (hasDifferentiated) setMeta((prev) => ({ ...prev, feedbackMode: 'differentiated' }));
        setItems(importedItems);
        setSelectedId(importedQuestions[0].id);
        setStatusMessage({
          type: 'success',
          text: `${importedQuestions.length} question(s) importée(s) depuis le gabarit Word.`
        });
        setHasUnsavedChanges(false);
      } else {
        throw new Error('Format non supporté. Veuillez importer un fichier .docx ou .xml.');
      }
    } catch (err) {
      setStatusMessage({ type: 'error', text: err.message || "Erreur lors de l'importation." });
    }
  };

  // ============================================================================
  // EXPORT XML MOODLE (SAUVEGARDE / ARCHIVE SANS GREP)
  // ============================================================================

  const handleExportXml = () => {
    const rootId = meta.quizId.trim() || 'QUIZ-AUTEUR';
    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<quiz>\n`;
    xml += `  <question type="category">\n    <category><text>${escapeXML(rootId)}</text></category>\n    <info format="html"><text></text></info>\n    <idnumber></idnumber>\n  </question>\n\n`;

    questionsOnly.forEach((q, idx) => {
      const qName = `${rootId}_Q${String(idx + 1).padStart(3, '0')}`;
      const weights = computePropositionWeights(q, meta.malusChoice, meta.autoMalusIndex);

      if (q.qType === 'TF') {
        const trueFrac = q.propositions[0]?.isCorrect ? '100' : '0';
        const falseFrac = q.propositions[1]?.isCorrect ? '100' : '0';
        xml += `  <question type="truefalse">\n`;
        xml += `    <name><text>${escapeXML(qName)}</text></name>\n`;
        xml += `    <questiontext format="html"><text><![CDATA[${stripTypo(q.statement)}]]></text></questiontext>\n`;
        xml += `    <generalfeedback format="html"><text><![CDATA[${meta.feedbackMode === 'general' ? stripTypo(q.fGeneral) : ''}]]></text></generalfeedback>\n`;
        xml += `    <defaultgrade>${q.points}</defaultgrade>\n`;
        xml += `    <penalty>1.0000000</penalty>\n`;
        xml += `    <hidden>0</hidden>\n`;
        xml += `    <answer fraction="${trueFrac}" format="moodle_auto_format"><text>true</text><feedback format="html"><text><![CDATA[${trueFrac === '100' ? stripTypo(q.fCorrect) : stripTypo(q.fIncorrect)}]]></text></feedback></answer>\n`;
        xml += `    <answer fraction="${falseFrac}" format="moodle_auto_format"><text>false</text><feedback format="html"><text><![CDATA[${falseFrac === '100' ? stripTypo(q.fCorrect) : stripTypo(q.fIncorrect)}]]></text></feedback></answer>\n`;
        xml += `  </question>\n\n`;
      } else {
        xml += `  <question type="multichoice">\n`;
        xml += `    <name><text>${escapeXML(qName)}</text></name>\n`;
        xml += `    <questiontext format="html"><text><![CDATA[${stripTypo(q.statement)}]]></text></questiontext>\n`;
        xml += `    <generalfeedback format="html"><text><![CDATA[${meta.feedbackMode === 'general' ? stripTypo(q.fGeneral) : ''}]]></text></generalfeedback>\n`;
        xml += `    <defaultgrade>${q.points}</defaultgrade>\n`;
        xml += `    <penalty>0.3333333</penalty>\n`;
        xml += `    <hidden>0</hidden>\n`;
        xml += `    <single>${q.qType === 'QCU' ? 'true' : 'false'}</single>\n`;
        xml += `    <shuffleanswers>${q.shuffleAnswers ? 'true' : 'false'}</shuffleanswers>\n`;
        xml += `    <answernumbering>none</answernumbering>\n`;
        xml += `    <correctfeedback format="html"><text><![CDATA[${meta.feedbackMode === 'differentiated' ? stripTypo(q.fCorrect) : 'Votre réponse est correcte.'}]]></text></correctfeedback>\n`;
        xml += `    <partiallycorrectfeedback format="html"><text><![CDATA[${meta.feedbackMode === 'differentiated' ? stripTypo(q.fPartial) : 'Votre réponse est partiellement correcte.'}]]></text></partiallycorrectfeedback>\n`;
        xml += `    <incorrectfeedback format="html"><text><![CDATA[${meta.feedbackMode === 'differentiated' ? stripTypo(q.fIncorrect) : 'Votre réponse est incorrecte.'}]]></text></incorrectfeedback>\n`;
        xml += `    <shownumcorrect/>\n`;
        q.propositions.forEach((p, pIdx) => {
          xml += `    <answer fraction="${weights[pIdx]}" format="html">\n`;
          xml += `      <text><![CDATA[${stripTypo(p.text)}]]></text>\n`;
          xml += `      <feedback format="html"><text></text></feedback>\n`;
          xml += `    </answer>\n`;
        });
        xml += `  </question>\n\n`;
      }
    });

    xml += `</quiz>`;
    const blob = new Blob([xml], { type: 'text/xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${rootId}_Auteur.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // ============================================================================
  // EXPORT GABARIT WORD (.docx) — SECTIONS A, B ET C
  // ============================================================================

  const handleExportDocx = async () => {
    if (isSavingDocx) return;
    setIsSavingDocx(true);
    try {
      const JSZip = await loadJSZip();
      const response = await fetch(gabaritWord);
      const arrayBuffer = await response.arrayBuffer();
      const zip = await JSZip.loadAsync(arrayBuffer);

      const docXmlStr = await zip.file('word/document.xml').async('text');
      const parser = new DOMParser();
      const xmlDoc = parser.parseFromString(docXmlStr, 'text/xml');

      let bulletNumId = null;
      const numFile = zip.file('word/numbering.xml');
      if (numFile) {
        const numXml = parser.parseFromString(await numFile.async('text'), 'text/xml');
        const firstNum = numXml.getElementsByTagName('w:num')[0];
        if (firstNum) bulletNumId = firstNum.getAttribute('w:numId');
      }

      const tables = Array.from(xmlDoc.getElementsByTagName('w:tbl'));
      const idCounter = { current: 8000 };

      // --- 1. SECTION A : MÉTADONNÉES ---
      const tableA = tables.find((t) => getRawWordText(t).toLowerCase().includes('objectifs d’évaluation') || getRawWordText(t).toLowerCase().includes("objectifs d'évaluation"));
      if (tableA) {
        Array.from(tableA.getElementsByTagName('w:tr')).forEach((tr) => {
          const cells = tr.getElementsByTagName('w:tc');
          if (cells.length < 2) return;
          const label = getRawWordText(cells[0]).toLowerCase();
          if (label.includes('séquence')) setCellPlainText(xmlDoc, cells[1], meta.sequenceTitle || '');
          else if (label.includes('objectifs')) setCellBullets(xmlDoc, cells[1], meta.objectives, bulletNumId);
          else if (label.includes('temps')) setCellPlainText(xmlDoc, cells[1], meta.estimatedTime ? `${meta.estimatedTime} minutes` : 'XX minutes');
          else if (label.includes('matériel')) setCellPlainText(xmlDoc, cells[1], meta.material || 'Aucun');
          else if (label.includes('consignes')) {setCellHtml(xmlDoc, cells[1], meta.instructions || '', bulletNumId);}
        });
      }

      // --- 2. SECTION B : STRUCTURE ET TOTAUX ---
      const tableBStruct = tables.find((t) => getRawWordText(t).toLowerCase().includes('numéro question apprenant'));
      if (tableBStruct) {
        const rowsB = Array.from(tableBStruct.getElementsByTagName('w:tr'));
        if (rowsB.length >= 2) {
          const templateRowB = rowsB[1].cloneNode(true);
          for (let r = 1; r < rowsB.length; r++) tableBStruct.removeChild(rowsB[r]);

          questionsOnly.forEach((q, idx) => {
            const rowClone = templateRowB.cloneNode(true);
            deduplicateWordIds(rowClone, idCounter);
            const cells = rowClone.getElementsByTagName('w:tc');
            const textStyle = q.isEssential ? { color: 'FF0000', bold: true } : {};

            if (cells[0]) setCellPlainText(xmlDoc, cells[0], ''); // Page réservée CIF
            if (cells[1]) setCellPlainText(xmlDoc, cells[1], String(idx + 1), textStyle);
            if (cells[2]) setCellPlainText(xmlDoc, cells[2], ''); // Pas de regroupements
            if (cells[3]) setCellPlainText(xmlDoc, cells[3], q.acquisitionLevel || '', textStyle);
            if (cells[4]) setWordCheckbox(xmlDoc, cells[4], 0, q.isRandom);
            if (cells[5]) setCellPlainText(xmlDoc, cells[5], String(idx + 1), textStyle);
            tableBStruct.appendChild(rowClone);
          });
        }
      }

      const tableBTotals = tables.find((t) => getRawWordText(t).toLowerCase().includes('total de points'));
      if (tableBTotals) {
        const rowsTot = Array.from(tableBTotals.getElementsByTagName('w:tr'));
        if (rowsTot.length >= 2) {
          const cells = rowsTot[1].getElementsByTagName('w:tc');
          if (cells[1]) setCellPlainText(xmlDoc, cells[1], String(questionsOnly.length));
          if (cells[4]) setCellPlainText(xmlDoc, cells[4], String(totalPoints));
          if (cells[5]) setCellPlainText(xmlDoc, cells[5], String(totalRandom));
          if (cells[6]) setCellPlainText(xmlDoc, cells[6], String(questionsOnly.length));
        }
      }

      // --- 3. SECTION C : MISSIONS ET QUESTIONS ---
      const templateTable = tables.find((tbl) => {
        const firstRow = tbl.getElementsByTagName('w:tr')[0];
        const firstCell = firstRow?.getElementsByTagName('w:tc')[0];
        return getRawWordText(firstCell).toLowerCase().includes('code');
      });
      if (!templateTable) throw new Error('Tableau modèle introuvable dans DA-WB_Gabarit.docx.');

      let templateTitleP = templateTable.previousSibling;
      while (templateTitleP && templateTitleP.nodeName !== 'w:p') templateTitleP = templateTitleP.previousSibling;
      const hasQuestionTitle = templateTitleP && getRawWordText(templateTitleP).toLowerCase().includes('question');

      // Repérage du paragraphe modèle Titre 3 ("SPX / Mission X")
      let templateMissionP = hasQuestionTitle ? templateTitleP.previousSibling : templateTable.previousSibling;
      while (templateMissionP && templateMissionP.nodeName !== 'w:p') templateMissionP = templateMissionP.previousSibling;
      const hasMissionTemplate = templateMissionP && getRawWordText(templateMissionP).toLowerCase().includes('mission');

      const parentNode = templateTable.parentNode;
      const insertAnchor = templateTable.nextSibling;
      const rootId = meta.quizId.trim();
      let qNum = 0;

      items.forEach((item) => {
        if (item.itemType === 'mission') {
          let missionP;
          if (hasMissionTemplate) {
            missionP = templateMissionP.cloneNode(true);
            const tNodes = missionP.getElementsByTagName('w:t');
            if (tNodes.length > 0) {
              tNodes[0].textContent = item.title;
              for (let i = 1; i < tNodes.length; i++) tNodes[i].textContent = '';
            }
          } else {
            missionP = xmlDoc.createElementNS(W_NS, 'w:p');
            const pPr = xmlDoc.createElementNS(W_NS, 'w:pPr');
            const pStyle = xmlDoc.createElementNS(W_NS, 'w:pStyle');
            pStyle.setAttribute('w:val', 'Titre3');
            pPr.appendChild(pStyle);
            missionP.appendChild(pPr);
            missionP.appendChild(createWordRun(xmlDoc, item.title, { bold: true, color: '005F69' }));
          }
          parentNode.insertBefore(missionP, insertAnchor);
          return;
        }

        // Question
        qNum += 1;
        const qCode = rootId ? `${rootId}_Q${String(qNum).padStart(3, '0')}` : `[Cadre réservé au CIF]`;
        const weights = computePropositionWeights(item, meta.malusChoice, meta.autoMalusIndex);

        if (hasQuestionTitle) {
          const titleClone = templateTitleP.cloneNode(true);
          const tNodes = titleClone.getElementsByTagName('w:t');
          if (tNodes.length > 0) {
            tNodes[0].textContent = `Question n°${qNum}`;
            for (let i = 1; i < tNodes.length; i++) tNodes[i].textContent = '';
          }
          if (item.isEssential) {
            Array.from(titleClone.getElementsByTagName('w:r')).forEach((r) => {
              let rPr = r.getElementsByTagName('w:rPr')[0];
              if (!rPr) {
                rPr = xmlDoc.createElementNS(W_NS, 'w:rPr');
                r.insertBefore(rPr, r.firstChild);
              }
              const oldColor = rPr.getElementsByTagName('w:color')[0];
              if (oldColor) rPr.removeChild(oldColor);
              const red = xmlDoc.createElementNS(W_NS, 'w:color');
              red.setAttribute('w:val', 'FF0000');
              rPr.appendChild(red);
            });
          }
          parentNode.insertBefore(titleClone, insertAnchor);
        }

        const tblClone = templateTable.cloneNode(true);
        deduplicateWordIds(tblClone, idCounter);
        const rows = Array.from(tblClone.getElementsByTagName('w:tr'));

        // Ligne 1 : Code
        if (rows[0]?.getElementsByTagName('w:tc')[1]) {
          setCellPlainText(xmlDoc, rows[0].getElementsByTagName('w:tc')[1], qCode);
        }
        // Ligne 2 : Objectif + Point(s)
        const row1Cells = rows[1]?.getElementsByTagName('w:tc');
        if (row1Cells?.[1]) setCellPlainText(xmlDoc, row1Cells[1], item.objective || '');
        if (row1Cells?.[3]) setCellPlainText(xmlDoc, row1Cells[3], String(item.points));

        // Ligne 3 : Type + Mélange
        const row2Cells = rows[2]?.getElementsByTagName('w:tc');
        if (row2Cells?.[1]) {
          setWordCheckbox(xmlDoc, row2Cells[1], 0, item.qType === 'QCM');
          setWordCheckbox(xmlDoc, row2Cells[1], 1, item.qType === 'QCU');
          setWordCheckbox(xmlDoc, row2Cells[1], 2, item.qType === 'TF');
        }
        if (row2Cells?.length >= 2) {
          const shuffleCell = row2Cells[row2Cells.length - 1];
          setWordCheckbox(xmlDoc, shuffleCell, 0, item.shuffleAnswers);
          setWordCheckbox(xmlDoc, shuffleCell, 1, !item.shuffleAnswers);
        }

        // Ligne 4 : Énoncé
        if (rows[3]?.getElementsByTagName('w:tc')[1]) {
          setCellHtml(xmlDoc, rows[3].getElementsByTagName('w:tc')[1], item.statement, bulletNumId);
        }
        // Ligne 5 : Support
        if (rows[4]?.getElementsByTagName('w:tc')[1]) {
          setCellPlainText(xmlDoc, rows[4].getElementsByTagName('w:tc')[1], item.support || '');
        }

        // Lignes Propositions & Feedbacks
        let feedbackIdx = -1;
        for (let r = rows.length - 1; r >= 5; r--) {
          if (getRawWordText(rows[r].getElementsByTagName('w:tc')[0]).toLowerCase().includes('feedback')) {
            feedbackIdx = r;
            break;
          }
        }

        if (feedbackIdx > 6) {
          const feedbackRow = rows[feedbackIdx];
          const propTemplateRow = rows[6].cloneNode(true);
          for (let r = 6; r < feedbackIdx; r++) tblClone.removeChild(rows[r]);

          item.propositions.forEach((p, pIdx) => {
            const pRow = propTemplateRow.cloneNode(true);
            deduplicateWordIds(pRow, idCounter);
            const pCells = pRow.getElementsByTagName('w:tc');
            if (pCells[0]) setWordCheckbox(xmlDoc, pCells[0], 0, p.isCorrect);
            if (pCells[1]) setCellHtml(xmlDoc, pCells[1], p.text, bulletNumId);
            if (pCells[2]) setCellPlainText(xmlDoc, pCells[2], String(weights[pIdx]));
            tblClone.insertBefore(pRow, feedbackRow);
          });

          const fbEntries = [];
          if (meta.feedbackMode === 'general') {
            fbEntries.push({ label: 'Explication', html: item.fGeneral || '' });
          } else {
            fbEntries.push({ label: 'Pour réponse correcte :', html: item.fCorrect || '' });
            if (item.qType === 'QCM') {
              fbEntries.push({ label: 'Pour réponse partiellement correcte :', html: item.fPartial || '' });
            }
            fbEntries.push({ label: 'Pour réponse incorrecte :', html: item.fIncorrect || '' });
          }

          const fbTemplateRow = feedbackRow.cloneNode(true);
          fbEntries.forEach((fb, idx) => {
            const targetRow = idx === 0 ? feedbackRow : fbTemplateRow.cloneNode(true);
            const fbCells = targetRow.getElementsByTagName('w:tc');
            if (fbEntries.length > 1 && fbCells[0]) {
              let tcPr = fbCells[0].getElementsByTagName('w:tcPr')[0];
              if (!tcPr) {
                tcPr = xmlDoc.createElementNS(W_NS, 'w:tcPr');
                fbCells[0].insertBefore(tcPr, fbCells[0].firstChild);
              }
              const oldMerge = tcPr.getElementsByTagName('w:vMerge')[0];
              if (oldMerge) tcPr.removeChild(oldMerge);
              const vMerge = xmlDoc.createElementNS(W_NS, 'w:vMerge');
              if (idx === 0) vMerge.setAttribute('w:val', 'restart');
              tcPr.appendChild(vMerge);
              if (idx > 0) setCellPlainText(xmlDoc, fbCells[0], '');
            }
            if (fbCells[1]) setCellPlainText(xmlDoc, fbCells[1], fb.label);
            if (fbCells[2]) setCellHtml(xmlDoc, fbCells[2], fb.html, bulletNumId);
            if (idx > 0) tblClone.appendChild(targetRow);
          });
        }

        parentNode.insertBefore(tblClone, insertAnchor);
        parentNode.insertBefore(xmlDoc.createElementNS(W_NS, 'w:p'), insertAnchor);
      });

      // Suppression des modèles originaux
      if (hasMissionTemplate) parentNode.removeChild(templateMissionP);
      if (hasQuestionTitle) parentNode.removeChild(templateTitleP);
      parentNode.removeChild(templateTable);

      const serializedXml = new XMLSerializer().serializeToString(xmlDoc);
      zip.file('word/document.xml', serializedXml);

      const blob = await zip.generateAsync({
        type: 'blob',
        mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      });

      const safeName = (meta.quizId || meta.sequenceTitle || 'Quiz_Auteur')
        .replace(/[^a-zA-Z0-9À-ÿ _-]/g, '_')
        .trim();
      const suggestedName = `${safeName}_Gabarit.docx`;

      // Mode "Enregistrer / Enregistrer sous" natif (Chrome, Edge)
      if (typeof window.showSaveFilePicker === 'function') {
        try {
          if (!fileHandleRef.current) {
            fileHandleRef.current = await window.showSaveFilePicker({
              suggestedName,
              types: [
                {
                  description: 'Document Word (.docx)',
                  accept: {
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx']
                  }
                }
              ]
            });
          }

          const writable = await fileHandleRef.current.createWritable();
          await writable.write(blob);
          await writable.close();

          setStatusMessage({
            type: 'success',
            text: `Enregistré dans « ${fileHandleRef.current.name} » !`
          });
          setHasUnsavedChanges(false);
          return;
        } catch (pickerErr) {
          // L'utilisateur a simplement cliqué sur "Annuler" dans la fenêtre Enregistrer sous
          if (pickerErr.name === 'AbortError') return;
          // En cas d'autre erreur (ex: fichier déplacé ou permission révoquée), on réinitialise le handle
          fileHandleRef.current = null;
        }
      }

      // Repli classique (Firefox, Safari ou contexte non sécurisé)
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = suggestedName;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMessage({ type: 'success', text: 'Gabarit Word (.docx) généré avec succès !' });
    } catch (err) {
      console.error(err);
      setStatusMessage({ type: 'error', text: `Erreur lors de la génération Word : ${err.message}` });
    } finally {
      setIsSavingDocx(false);
    }
  };

  const handleExportDocxRef = useRef(handleExportDocx);
  useEffect(() => {
    handleExportDocxRef.current = handleExportDocx;
  });
  // ============================================================================
  // RENDU INTERFACE
  // ============================================================================

  const incompleteQuestions = questionsOnly
    .map((q) => ({ q, num: questionNumberMap[q.id], ...validateQuestion(q) }))
    .filter((x) => !x.isValid);

  const editorialWarnings = questionsOnly
    .map((q) => ({ q, num: questionNumberMap[q.id], warnings: auditQuestionEditorial(q, meta.feedbackMode) }))
    .filter((x) => x.warnings.length > 0);

  const steps = [
    { num: 1, label: 'Caractéristiques', icon: Settings },
    { num: 2, label: `Questions (${questionsOnly.length})`, icon: ListChecks },
    { num: 3, label: 'Structure', icon: FileText },
    { num: 4, label: 'Export', icon: Download }
  ];

  return (
    <div className="w-full max-w-7xl mx-auto">
      <style>{`
        .ck-editor__editable_inline { min-height: 54px; font-size: 0.8125rem; padding: 0.25rem 0.6rem !important; }
        .ck-balloon-cell.ck-editor__editable_inline { min-height: 30px !important; padding: 0.35rem 0.6rem !important; }
        .ck-balloon-cell p { margin: 0 !important; }
        .ck-content li { margin-left: 1.5rem; }
        .ck-content .table {margin-left: 0 !important; margin-right: auto !important; min-width: 60%;}
        .custom-slider { -webkit-appearance: none; background: transparent; width: 100%; height: 100%; }
        .custom-slider::-webkit-slider-thumb {
          -webkit-appearance: none; height: 22px; width: 22px; border-radius: 50%;
          background: white; border: 4px solid #3b82f6; cursor: pointer; box-shadow: 0 2px 5px rgba(0,0,0,0.2);
        }
          .ck .ck-toolbar__items { height: 30px; }
          .ck .ck-button { padding: 1px 0px; margin: 0 1px; }
        @keyframes fadeIn {
        from { opacity: 0; transform: translateY(4px); }
        to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-in {
        animation: fadeIn 0.2s ease-out forwards;
        }
        .typo-highlight {
        background-color: #fef08a;
        color: #854d0e;
        border-radius: 2px;
        }
      `}</style>

      <div className="bg-white rounded-[2rem] shadow-[0_30px_100px_rgba(0,0,0,0.08)] border border-slate-100 overflow-hidden flex flex-col">
        {/* EN-TÊTE + BARRE TRANSVERSALE */}
        <div className="p-6 border-b border-slate-100 flex flex-wrap items-center justify-between gap-1 bg-white">
          <div className="flex items-center gap-4 pb-2">
            <div className="p-3 bg-emerald-400 rounded-xl shadow-lg shadow-slate-200">
              <ListChecks className="text-white" size={24} />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-slate-800">Concepteur de Quiz Auteur</h1>
              <p className="text-emerald-400 text-xs font-bold tracking-[0.2em] uppercase mt-0.5">
                Rédaction guidée → Gabarit Word
              </p>
            </div>
          </div>


          <div className="space-y-1 min-w-[200px]">
            <div className="flex flex-wrap items-center justify-end gap-2">
            <button
                onClick={handleUndo}
                disabled={history.length === 0}
                title={
                    history.length > 0
                    ? `Annuler : ${history[history.length - 1].label}(Ctrl+Z)`
                    : 'Aucune action à annuler'
                }
                className="px-3 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                >
                <Undo2 size={15} className="text-slate-600" />
                <span>Annuler</span>
                {history.length > 0 && (
                    <span className="px-1.5 py-0 rounded-md bg-slate-200 text-slate-700 text-[10px] font-black">
                    {history.length}
                    </span>
                )}
            </button>
            <input
              type="file"
              ref={importInputRef}
              className="hidden"
              accept=".docx,.xml"
              onClick={(e) => { e.target.value = null; }}
              onChange={(e) => handleImportFile(e.target.files[0])}
            />
            <button
              onClick={() => importInputRef.current.click()}
              className="px-3.5 py-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 rounded-xl text-xs font-bold flex items-center gap-2 transition-colors"
            >
              <UploadCloud size={15} className="text-indigo-600" /> Importer (.docx / .xml)
            </button>
            <button
              onClick={handleExportDocx}
              disabled={isSavingDocx}
              className={`px-3.5 py-2 border rounded-xl text-xs font-bold flex items-center gap-2 transition-colors disabled:opacity-70 disabled:cursor-wait ${
              hasUnsavedChanges
                  ? 'bg-amber-100 hover:bg-amber-200 border-amber-300 text-amber-800'
                  : 'bg-emerald-200 hover:bg-emerald-300 border-emerald-200 text-emerald-700'
                  }`}
            >
              {isSavingDocx ? (
                <>
                  <Loader2 size={15} className="animate-spin" /> Enregistrement...
                </>
              ) : (
                <>
                  <Download size={15} /> Sauvegarder .docx
                </>
              )}
            </button>
            <button
              onClick={resetAll}
              title="Réinitialiser le quiz"
              className="p-2 bg-slate-50 hover:bg-red-50 border border-slate-200 text-slate-400 hover:text-red-600 rounded-xl transition-colors"
            >
              <RotateCcw size={15} />
            </button>
            </div>
            <div className="mr-0">
                <p className="text-xs text-slate-400 text-right">
                Pensez à sauvegarder (Ctrl+S) régulièrement votre travail sur votre poste car le navigateur peut effacer les données.
                </p>
            </div>
          </div>
        </div>

        {/* STEPPER HORIZONTAL 4 ÉTAPES */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2 overflow-x-auto">
          {steps.map((s, idx) => {
            const Icon = s.icon;
            const active = step === s.num;
            const passed = step > s.num;
            return (
              <React.Fragment key={s.num}>
                <button
                  onClick={() => setStep(s.num)}
                  className={`flex items-center gap-2.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all shrink-0 ${
                    active
                      ? 'bg-slate-800 text-white shadow-md'
                      : passed
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-white text-slate-500 border border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] ${
                    active ? 'bg-indigo-500 text-white' : passed ? 'bg-emerald-500 text-white' : 'bg-slate-100 text-slate-500'
                  }`}>
                    {passed ? <Check size={12} /> : s.num}
                  </span>
                  <Icon size={14} />
                  <span>{s.label}</span>
                </button>
                {idx < steps.length - 1 && <div className="h-px flex-1 bg-slate-200 min-w-[20px]" />}
              </React.Fragment>
            );
          })}
        </div>

        {/* BANNIÈRE RÉCUPÉRATION LOCALSTORAGE */}
        {pendingBackup && (
        <div className="mx-6 mt-4 p-3 bg-amber-50 border border-amber-200 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-amber-900 text-xs font-bold">
            <AlertTriangle size={18} className="text-amber-600 shrink-0" />
            <span>Une session précédente non fermée a été détectée dans votre navigateur.</span>
            </div>
            <div className="flex gap-2">
            <button onClick={restoreBackup} className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg">
                Restaurer
            </button>
            <button onClick={ignoreBackup} className="px-3 py-1.5 bg-white border border-amber-200 text-amber-800 text-xs font-bold rounded-lg">
                Ignorer
            </button>
            </div>
        </div>
        )}

        {/* MESSAGE DE STATUT */}
        {statusMessage && (
          <div className={`mx-6 mt-4 p-3 rounded-xl text-xs font-bold flex items-center justify-between ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-red-50 text-red-700 border border-red-200'
          }`}>
            <span>{statusMessage.text}</span>
            <button onClick={() => setStatusMessage(null)} className={`px-3 py-1.5 text-xs font-bold rounded-lg ${
            statusMessage.type === 'success'
              ? 'bg-emerald-300 hover:bg-emerald-400 text-emerald-800 border border-emerald-200'
              : 'bg-red-200 hover:bg-red-400 text-red-700 border border-red-200'
          }`}>Fermer</button>
          </div>
        )}

        {/* ================================================================ */}
        {/* ÉTAPE 1 : CARACTÉRISTIQUES & PARAMÈTRES (SECTION A)              */}
        {/* ================================================================ */}
        {step === 1 && (
          <div className="p-8 grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="space-y-3">
              <h2 className="text-sm font-bold  tracking-widest text-slate-400">
                Informations générales du quiz
              </h2>

              <div>
                <label className="text-sm font-semibold text-slate-600 tracking-wider block mb-1.5">
                  Identifiant du quiz (optionnel, max 30 car.)
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={meta.quizId}
                  onChange={(e) => setMeta({ ...meta, quizId: e.target.value })}
                  placeholder="Ex : 3-0421-DA-WB-06-26"
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div>
                <label className="text-sm font-semibold text-slate-600 tracking-wider block mb-1.5">
                  N° et titre de la/des séquence(s) évaluée(s) (optionnel)
                </label>
                <input
                  type="text"
                  value={meta.sequenceTitle}
                  onChange={(e) => setMeta({ ...meta, sequenceTitle: e.target.value })}
                  placeholder="Ex : Séquence 1 – Découverte de l'environnement"
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:border-indigo-400"
                />
              </div>

              <div>
                <div>
                <div className="flex justify-between items-center mb-1.5">
                    <label className="text-sm font-semibold text-slate-600 tracking-wider">
                    Objectifs d’évaluation (optionnel)
                    </label>
                    <span className="text-[11px] text-slate-400">
                    Une ligne par objectif (Entrée pour ajouter une puce)
                    </span>
                </div>
                <textarea
                    rows={4}
                    value={meta.objectives.map((obj) => `• ${obj}`).join('\n')}
                    onChange={(e) => {
                    const lines = e.target.value
                        .split('\n')
                        .map((line) => line.replace(/^[•\-*]\s?/, ''));
                    setMeta({ ...meta, objectives: lines.length > 0 ? lines : [''] });
                    }}
                    placeholder="• Objectif 1..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 leading-relaxed focus:outline-none focus:border-indigo-400 resize-y"
                />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-sm font-semibold text-slate-600 tracking-wider block mb-1.5">
                    Temps estimé (minutes)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={meta.estimatedTime}
                    onChange={(e) => setMeta({ ...meta, estimatedTime: e.target.value })}
                    placeholder="Ex : 20"
                    className="w-full p-1 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700"
                  />
                </div>
                <div>
                  <label className="text-sm font-semibold text-slate-600 tracking-wider block mb-1.5">
                    Matériel autorisé
                  </label>
                  <input
                    type="text"
                    value={meta.material}
                    onChange={(e) => setMeta({ ...meta, material: e.target.value })}
                    placeholder="Ex : Calculatrice, livre de cours..."
                    className="w-full p-1 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700"
                  />
                </div>
              </div>

                <div>
                <div className="flex items-center justify-between mb-1.5">
                    <label className="text-sm font-semibold text-slate-600 tracking-wider">
                    Consignes spécifiques (optionnel)
                    </label>
                </div>
                <div
                contentEditable
                suppressContentEditableWarning
                onBlur={(e) => setMeta({ ...meta, instructions: e.currentTarget.innerHTML })}
                dangerouslySetInnerHTML={{ __html: meta.instructions }}
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:border-indigo-400 min-h-[90px]"
                />
                </div>
            </div>

            <div className="space-y-3">
              <h2 className="text-sm font-bold tracking-widest text-slate-400">
                Paramètres pédagogiques globaux
              </h2>

              {/* MODE DE FEEDBACK */}
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
                <label className="text-sm font-semibold text-slate-600 tracking-wider block">
                  Mode de feedback du quiz
                </label>
                <div className="gap-2 flex">
                <label className="flex flex-1 items-start gap-3 items-center p-3 bg-white border border-slate-200 rounded-xl cursor-pointer hover:border-indigo-300">
                  <input
                    type="radio"
                    name="feedbackMode"
                    checked={meta.feedbackMode === 'general'}
                    onChange={() => setMeta({ ...meta, feedbackMode: 'general' })}
                    className="mt-1 accent-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-800">Feedback Explication</p>
                    <p className="text-xs text-slate-500">Un seul champ <strong>« Explication »</strong> affiché pour chaque question.</p>
                  </div>
                </label>
                <label className="flex flex-1 items-start gap-3 items-center p-3 bg-white border border-slate-200 rounded-xl cursor-pointer hover:border-indigo-300">
                  <input
                    type="radio"
                    name="feedbackMode"
                    checked={meta.feedbackMode === 'differentiated'}
                    onChange={() => setMeta({ ...meta, feedbackMode: 'differentiated' })}
                    className="mt-1 accent-indigo-600"
                  />
                  <div>
                    <p className="text-sm font-bold text-slate-800">Feedbacks différenciés</p>
                    <p className="text-xs text-slate-500">Champs distincts (réponse est <strong>correcte, partiellement correcte (QCM) ou incorrecte</strong> pour chaque question).</p>
                  </div>
                </label>
                </div>
              </div>

              {/* STRATÉGIE DE MALUS QCM */}
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-4">
                <label className="text-sm font-semibold text-slate-600 tracking-wider block">
                  Stratégie de malus (pour les QCM)
                </label>
                <div className="flex flex-wrap gap-3">
                  {[
                    { val: '-10', lbl: '-10 %' },
                    { val: '-12.5', lbl: '-12.5 %' },
                    { val: '-14.2857142857143', lbl: '-14.3 %' },
                    { val: '-16.6666666666667', lbl: '-16.6 %' },
                    { val: 'auto', lbl: 'Auto' }
                  ].map((opt) => (
                    <label key={opt.val} className="flex items-center gap-1.5 cursor-pointer bg-white px-3 py-1.5 rounded-lg border border-slate-200">
                      <input
                        type="radio"
                        name="malusChoice"
                        value={opt.val}
                        checked={meta.malusChoice === opt.val}
                        onChange={(e) => setMeta({ ...meta, malusChoice: e.target.value })}
                        className="accent-indigo-600"
                      />
                      <span className="text-xs font-bold text-slate-700">{opt.lbl}</span>
                    </label>
                  ))}
                </div>

                {meta.malusChoice === 'auto' && (
                  <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                    <div className="flex justify-between text-[10px] font-black text-slate-400 uppercase tracking-widest">
                      <span className="flex-[6] text-center">Encouragement</span>
                      <span className="flex-[7] text-center">Valorisation</span>
                      <span className="flex-[1] text-center">Exig.</span>
                      <span className="flex-[1] text-center">Solid.</span>
                    </div>
                    <div className="relative py-2">
                      <div className="absolute inset-0 flex items-center px-2 pointer-events-none">
                        <div className="w-full h-3.5 rounded-full flex overflow-hidden opacity-80">
                          <div className="flex-[6] bg-emerald-400" />
                          <div className="flex-[7] bg-blue-400 border-l border-white/30" />
                          <div className="flex-[1] bg-amber-400 border-l border-white/30" />
                          <div className="flex-[1] bg-red-400 border-l border-white/30" />
                        </div>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="14"
                        step="1"
                        value={meta.autoMalusIndex}
                        onChange={(e) => setMeta({ ...meta, autoMalusIndex: Number(e.target.value) })}
                        className="custom-slider relative z-10"
                      />
                    </div>
                    <div className="p-3 bg-slate-50 rounded-xl text-xs text-slate-600">
                      <p className="font-black text-slate-800 mb-1">
                        {AUTO_MALUS_OPTIONS[meta.autoMalusIndex].zone} ({AUTO_MALUS_OPTIONS[meta.autoMalusIndex].label})
                      </p>
                      <p>{AUTO_MALUS_OPTIONS[meta.autoMalusIndex].desc}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* ÉTAPE 2 : CONCEPTION DES QUESTIONS & MISSIONS (SECTION C)        */}
        {/* ================================================================ */}
        {step === 2 && (
          <div className="flex flex-col lg:flex-row min-h-[650px]">
            {/* PANNEAU GAUCHE : LISTE DND */}
            <div className="lg:w-[32%] p-5 border-r border-slate-100 bg-slate-50/70 flex flex-col">
              <div className="flex gap-2 mb-4">
                <button
                  onClick={addQuestion}
                  className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Plus size={15} /> Question
                </button>
                <button
                  onClick={addMission}
                  className="px-3 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
                >
                  <Plus size={15} /><Bookmark size={14} /> Mission
                </button>
              </div>

              <div className="flex-1 overflow-y-auto space-y-2 pr-1 max-h-[68vh]">
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
                  <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                    {items.map((item) => (
                      <SortableListItem
                        key={item.id}
                        item={item}
                        questionNumber={questionNumberMap[item.id]}
                        quizId={meta.quizId}
                        isSelected={selectedId === item.id}
                        onSelect={setSelectedId}
                        onDuplicate={duplicateQuestion}
                        onDelete={deleteItem}
                        onRename={(id, newTitle) => updateItem(id, { title: newTitle })}
                        points={item.points}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              </div>
            </div>

            {/* PANNEAU DROIT : ÉDITEUR */}
            <div className="lg:w-[68%] p-6 overflow-y-auto max-h-[75vh] bg-white">
              {!selectedItem ? (
                <div className="h-full flex items-center justify-center text-slate-400 text-sm font-bold">
                  Sélectionnez ou ajoutez une question pour commencer.
                </div>
              ) : (
                <div className="space-y-3">
                {/* EN-TÊTE COMPACT */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                    <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-widest text-indigo-600">
                        Question n°{questionNumberMap[selectedItem.id]}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                        {meta.quizId ? `${meta.quizId}_Q${String(questionNumberMap[selectedItem.id]).padStart(3, '0')}` : 'Code CIF'}
                    </span>
                    </div>
                    <div className="flex items-center gap-4">
                    <button
                        onClick={() => handleMagicGrep(selectedItem)}
                        title="Appliquer les règles typographiques GREP sur cette question"
                        className={`px-2.5 py-1 border rounded-lg text-[11px] font-bold flex items-center gap-1.5 transition-colors ${
                            grepCount === null
                            ? 'bg-amber-50 hover:bg-amber-100 border-amber-200 text-amber-800'
                            : grepCount === 0
                            ? 'bg-slate-100 border-slate-200 text-slate-600'
                            : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        }`}
                        >
                        {grepCount === null ? (
                            <>
                            <Wand2 size={13} className="text-amber-600" /> Typo GREP
                            </>
                        ) : (
                            <>
                            <Check size={13} /> {grepCount} MODIF{grepCount > 1 ? 'S' : ''}
                            </>
                        )}
                        </button>
                    </div>
                </div>

                {/* GRILLE MÉTADONNÉES + TIROIR OPTIONS AVANCÉES */}
                {(() => {
                  const hasAdvancedValues = Boolean(
                    selectedItem.objective?.trim() ||
                    selectedItem.support?.trim() ||
                    selectedItem.isRandom ||
                    selectedItem.isEssential
                  );

                  return (
                    <div className="relative bg-slate-50 border border-slate-200 rounded-xl p-2.5 mb-3">
                      {/* Ligne 1 : Toujours visible (Typologie, Niveau d'acquisition, Points) */}
                      <div className="grid grid-cols-12 gap-2 items-center">
                        <div className="col-span-5 flex items-center gap-1">
                          <p className="text-xs mr-2 font-bold text-slate-500 tracking-wider">Typologie</p>
                          {[
                            { val: 'QCU', lbl: 'QCU' },
                            { val: 'QCM', lbl: 'QCM' },
                            { val: 'TF', lbl: 'Vrai/Faux' }
                          ].map((t) => (
                            <button
                              key={t.val}
                              onClick={() => handleQuestionTypeChange(selectedItem, t.val)}
                              className={`flex-1 py-1 rounded-md text-[11px] font-bold transition-colors ${
                                selectedItem.qType === t.val
                                  ? 'bg-indigo-600 text-white shadow-sm'
                                  : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300'
                              }`}
                            >
                              {t.lbl}
                            </button>
                          ))}
                        </div>

                        <div className="col-span-3 col-start-8">
                          <select
                            value={selectedItem.acquisitionLevel}
                            onChange={(e) => updateItem(selectedItem.id, { acquisitionLevel: e.target.value })}
                            className="w-full px-2 py-0.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 focus:outline-none focus:border-indigo-400"
                          >
                            {ACQUISITION_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>{lvl || 'Niveau d’acquisition...'}</option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-2 flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2 py-1">
                          <span className="text-[10px] ml-2 font-black text-slate-400">Points</span>
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={selectedItem.points}
                            onChange={(e) => updateItem(selectedItem.id, { points: Number(e.target.value) })}
                            className="w-full text-xs font-bold text-slate-800 text-right focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Ligne 2 (Tiroir dépliable) : Objectif, Support, Aléatoire, Essentielle */}
                      {showAdvancedMeta && (
                        <div className="mt-2.5 pt-1.5 border-t border-slate-200/80 grid grid-cols-12 gap-2 items-center animate-fade-in">
                          <div className="col-span-5">
                            <input
                              type="text"
                              value={selectedItem.objective}
                              onChange={(e) => updateItem(selectedItem.id, { objective: e.target.value })}
                              placeholder="Objectif pédagogique (optionnel)..."
                              className="w-full px-2.5 py-0.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-indigo-400"
                            />
                          </div>

                          <div className="col-span-4">
                            <input
                              type="text"
                              value={selectedItem.support}
                              onChange={(e) => updateItem(selectedItem.id, { support: e.target.value })}
                              placeholder="Support (ex: schéma, annexe)..."
                              className="w-full px-2.5 py-0.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-none focus:border-indigo-400"
                            />
                          </div>

                          <div className="col-span-3 flex items-center justify-end gap-3 pr-1">
                            <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedItem.isRandom}
                                onChange={(e) => updateItem(selectedItem.id, { isRandom: e.target.checked })}
                                className="accent-indigo-600"
                              />
                              Aléatoire
                            </label>
                            <label className="flex items-center gap-1.5 text-[11px] font-bold text-red-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={selectedItem.isEssential}
                                onChange={(e) => updateItem(selectedItem.id, { isEssential: e.target.checked })}
                                className="accent-red-600"
                              />
                              Essentielle
                            </label>
                          </div>
                        </div>
                      )}

                      {/* Languette chevron en bas à droite */}
                      <button
                        type="button"
                        onClick={() => setShowAdvancedMeta((prev) => !prev)}
                        title={showAdvancedMeta ? 'Masquer les options avancées' : 'Afficher objectif, support, aléatoire et essentielle'}
                        className="absolute -bottom-3 right-6 h-3 px-2.5 bg-slate-50 hover:bg-slate-100 border border-t-0 border-slate-200 rounded-b-lg flex items-center justify-center gap-1 text-slate-500 hover:text-indigo-600 transition-colors shadow-xs"
                      >
                        {!showAdvancedMeta && hasAdvancedValues && (
                          <span className="w-1 h-1 rounded-full bg-indigo-500" title="Des options avancées sont renseignées" />
                        )}
                        <ChevronDown
                          size={13}
                          className={`transition-transform duration-200 ${showAdvancedMeta ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </div>
                  );
                })()}
                {/* ÉNONCÉ */}
                <div className="space-y-1 rounded-xl transition-all pt-2">
                    <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider">
                        Énoncé de la question *
                    </label>
                    <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Info size={12} className="text-blue-500" />
                        Images/médias à insérer dans le Word après export
                    </span>
                    </div>
                    <RichTextEditor 
                    key={`stmt_${selectedItem.id}`}
                    config={CK_CONFIG_FULL}
                    data={selectedItem.statement}
                    onChange={(val) => updateItem(selectedItem.id, { statement: val })}
                    />
                </div>

                {/* PROPOSITIONS (BALLOON EDITOR — SANS BARRE D'OUTILS FIXE) */}
                <div className="space-y-1.5">
                   <div className="flex grid grid-cols-12 items-center mb-2">
                    <label className="text-[11px] col-span-5 font-black text-slate-600 uppercase tracking-wider">
                        Propositions <span className="font-normal normal-case text-slate-400">(surlignez le texte pour mettre en forme)</span>
                    </label>
                        <div className="col-span-3 col-start-9 mr-2 flex items-center justify-center gap-2 bg-white border border-slate-200 rounded-lg py-1 px-2">
                          <span className="text-[10px] font-black text-slate-400">Mélange activé</span>
                          {selectedItem.qType === 'TF' ? (
                          <span className="text-[11px] font-bold text-slate-400">Non</span>
                          ) : (
                          <div className="flex items-center gap-2">
                              <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer">
                              <input
                                  type="radio"
                                  checked={selectedItem.shuffleAnswers}
                                  onChange={() => updateItem(selectedItem.id, { shuffleAnswers: true })}
                                  className="accent-indigo-600"
                              /> Oui
                              </label>
                              <label className="flex items-center gap-1 text-[11px] font-bold text-slate-700 cursor-pointer">
                              <input
                                  type="radio"
                                  checked={!selectedItem.shuffleAnswers}
                                  onChange={() => updateItem(selectedItem.id, { shuffleAnswers: false })}
                                  className="accent-indigo-600"
                              /> Non
                              </label>
                          </div>
                          )}
                        </div>

                    {selectedItem.qType !== 'TF' && (
                        <button
                        onClick={() =>
                            updateItem(selectedItem.id, {
                            propositions: [
                                ...selectedItem.propositions,
                                { id: `p_${Date.now()}`, text: '', isCorrect: false }
                            ]
                            })
                        }
                        className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 flex items-center gap-1"
                        >
                        <Plus size={13} /> Ajouter
                        </button>
                    )}
                    </div>

                    {(() => {
                    const weights = computePropositionWeights(selectedItem, meta.malusChoice, meta.autoMalusIndex);
                    return selectedItem.propositions.map((prop, pIdx) => {
                        const wNum = Number(weights[pIdx]);
                        return (
                        <div
                            key={prop.id}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl border ${
                            prop.isCorrect ? 'bg-emerald-50/50 border-emerald-200' : 'bg-slate-50 border-slate-200'
                            }`}
                        >
                            {selectedItem.qType === 'QCM' ? (
                            <input
                                type="checkbox"
                                checked={prop.isCorrect}
                                onChange={(e) => {
                                const next = selectedItem.propositions.map((p, i) =>
                                    i === pIdx ? { ...p, isCorrect: e.target.checked } : p
                                );
                                updateItem(selectedItem.id, { propositions: next });
                                }}
                                className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                            />
                            ) : (
                            <input
                                type="radio"
                                name={`correct_${selectedItem.id}`}
                                checked={prop.isCorrect}
                                onChange={() => {
                                const next = selectedItem.propositions.map((p, i) => ({
                                    ...p,
                                    isCorrect: i === pIdx
                                }));
                                updateItem(selectedItem.id, { propositions: next });
                                }}
                                className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
                            />
                            )}

                            <div className="flex-1 min-w-0">
                            {selectedItem.qType === 'TF' ? (
                                <div className="py-1 text-xs font-bold text-slate-800">{prop.text}</div>
                            ) : (
                                <RichTextEditor
                                key={`prop_${prop.id}`}
                                variant="balloon"
                                config={CK_CONFIG_SIMPLE}
                                placeholder={`Proposition ${pIdx + 1}...`}
                                data={prop.text}
                                onChange={(val) => {
                                    const next = selectedItem.propositions.map((p, i) =>
                                    i === pIdx ? { ...p, text: val } : p
                                    );
                                    updateItem(selectedItem.id, { propositions: next });
                                }}
                                />
                            )}
                            </div>

                            <span className={`px-2 py-0.5 rounded text-[10px] font-black shrink-0 ${
                            wNum > 0
                                ? 'bg-emerald-100 text-emerald-700'
                                : wNum < 0
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-200 text-slate-600'
                            }`}>
                            {wNum > 0 ? `+${weights[pIdx]}` : weights[pIdx]}%
                            </span>

                            {selectedItem.qType !== 'TF' && selectedItem.propositions.length > 2 && (
                            <button
                                onClick={() => {
                                    pushHistory('Suppression proposition');
                                    updateItem(selectedItem.id, {
                                        propositions: selectedItem.propositions.filter((_, i) => i !== pIdx)
                                    });
                                    }}
                                className="text-slate-400 hover:text-red-500 p-1 shrink-0"
                            >
                                <Trash2 size={13} />
                            </button>
                            )}
                        </div>
                        );
                    });
                    })()}
                </div>

                {/* FEEDBACKS */}
                <div className="space-y-2 pt-2 border-t border-slate-100 rounded-xl transition-all">
                    <label className="text-[11px] font-black text-slate-600 uppercase tracking-wider block">
                    Feedback(s)
                    </label>
                    {meta.feedbackMode === 'general' ? (
                    <RichTextEditor
                        key={`fbgen_${selectedItem.id}`}
                        config={CK_CONFIG_FULL}
                        placeholder="Explication affichée après la réponse..."
                        data={selectedItem.fGeneral}
                        onChange={(val) => updateItem(selectedItem.id, { fGeneral: val })}
                    />
                    ) : (
                    <div className="space-y-2.5">
                        <div>
                        <span className="text-[10px] font-bold text-emerald-600 block mb-0.5">Pour réponse correcte :</span>
                        <RichTextEditor
                            key={`fbcor_${selectedItem.id}`}
                            config={CK_CONFIG_FULL}
                            data={selectedItem.fCorrect}
                            onChange={(val) => updateItem(selectedItem.id, { fCorrect: val })}
                        />
                        </div>
                        {selectedItem.qType === 'QCM' && (
                        <div>
                            <span className="text-[10px] font-bold text-amber-600 block mb-0.5">Pour réponse partiellement correcte :</span>
                            <RichTextEditor
                            key={`fbpar_${selectedItem.id}`}
                            config={CK_CONFIG_FULL}
                            data={selectedItem.fPartial}
                            onChange={(val) => updateItem(selectedItem.id, { fPartial: val })}
                            />
                        </div>
                        )}
                        <div>
                        <span className="text-[10px] font-bold text-red-600 block mb-0.5">Pour réponse incorrecte :</span>
                        <RichTextEditor
                            key={`fbinc_${selectedItem.id}`}
                            config={CK_CONFIG_FULL}
                            data={selectedItem.fIncorrect}
                            onChange={(val) => updateItem(selectedItem.id, { fIncorrect: val })}
                        />
                        </div>
                    </div>
                    )}
                </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* ÉTAPE 3 : RÉCAPITULATIF & STRUCTURE (SECTION B)                  */}
        {/* ================================================================ */}
        {step === 3 && (
          <div className="p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-black tracking-widest text-slate-400">
                  Tableau récapitulatif
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Vous pouvez ajuster ici le niveau d'acquisition, le caractère essentiel pour les DCA ou le caractère aléatoire de chaque question.
                </p>
              </div>
              <div className="flex gap-3 text-xs font-bold">
                <span className="px-3 py-1.5 bg-slate-100 rounded-lg text-slate-700">
                  Questions : {questionsOnly.length}
                </span>
                <span className="px-3 py-1.5 bg-indigo-50 rounded-lg text-indigo-700">
                  Total points : {totalPoints}
                </span>
                <span className="px-3 py-1.5 bg-slate-100 rounded-lg text-slate-700">
                  Aléatoires : {totalRandom}
                </span>
              </div>
            </div>

            {totalPoints % 20 !== 0 && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-xs font-bold text-amber-800">
                <AlertTriangle size={18} className="text-amber-600 shrink-0" />
                <span>
                  Avertissement non bloquant : le total actuel est de {totalPoints} point(s). La note finale recommandée par le gabarit est un multiple de 20 pour que l'apprenant puisse facilement vérifier.
                </span>
              </div>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-2xl">
              <table className="w-full text-left text-xs/[0.7rem]">
                <thead className="bg-slate-800 text-white uppercase tracking-wider text-[10px]">
                  <tr>
                    <th className="p-3">Page (CIF)</th>
                    <th className="p-3">N° Apprenant</th>
                    <th className="p-3">Aperçu énoncé</th>
                    <th className="p-3">Niveau d'acquisition</th>
                    <th className="p-3 text-center">Question Essentielle</th>
                    <th className="p-3 text-center">Aléatoire</th>
                    <th className="p-3 text-right">Points</th>
                    <th className="p-3 text-right">N° Auteur</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {questionsOnly.map((q, idx) => (
                    <tr key={q.id} className={`text-xs/[0.5rem] ${q.isEssential ? 'bg-red-100 hover:bg-red-200' : 'bg-white hover:bg-slate-50'}`}>
                      <td className="px-3 py-0.5 text-slate-400 italic">Réservé CIF</td>
                      <td className={`text-xs font-black px-3 py-0.5 ${q.isEssential ? 'text-red-600' : 'text-slate-800'}`}>{idx + 1}</td>
                      <td className="px-3 py-0.5 text-slate-600 max-w-xs truncate">{stripHtml(q.statement) || '—'}</td>
                      <td className="px-3 py-0.5">
                        <select
                          value={q.acquisitionLevel}
                          onChange={(e) => updateItem(q.id, { acquisitionLevel: e.target.value })}
                          className="py-0.5 px-2 bg-white border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                        >
                          {ACQUISITION_LEVELS.map((lvl) => (
                            <option key={lvl} value={lvl}>{lvl || '—'}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={q.isEssential}
                          onChange={(e) => updateItem(q.id, { isEssential: e.target.checked })}
                          className="w-4 h-4 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="p-3 text-center">
                        <input
                          type="checkbox"
                          checked={q.isRandom}
                          onChange={(e) => updateItem(q.id, { isRandom: e.target.checked })}
                          className="w-4 h-4 accent-indigo-600 cursor-pointer"
                        />
                      </td>
                      <td className="p-3 text-right font-bold text-slate-700">{q.points}</td>
                      <td className="p-3 text-right font-bold text-slate-700">{idx + 1}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* APERÇU FEEDBACK GLOBAL PAR DÉFAUT */}
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl space-y-2 text-xs text-slate-600">
              <h3 className="font-black text-slate-500 tracking-widest text-[11px] mb-2">
                Feedback global (conservé par défaut dans le gabarit)
              </h3>
              <p><strong>60 % à 100 % :</strong> Vous maîtrisez la majorité des concepts abordés. Une relecture régulière et quelques précisions supplémentaires vous aideront à atteindre une maîtrise complète.</p>
              <p><strong>40 % à 60 % :</strong> Vous avez acquis une partie des notions, mais certaines restent encore fragiles. Une révision ciblée sur les points moins maîtrisés vous permettra de consolider votre compréhension et d’améliorer vos résultats.</p>
              <p><strong>0 % à 40 % :</strong> Votre score montre que les bases ne sont pas encore acquises. Il est important de reprendre les notions essentielles des trois séquences et de refaire des exercices pour renforcer vos connaissances.</p>
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* ÉTAPE 4 : EXPORT & VALIDATION                                    */}
        {/* ================================================================ */}
        {step === 4 && (
          <div className="p-8 max-w-3xl mx-auto w-full space-y-6">
            <div className="text-center space-y-2">
              <h2 className="text-xl font-black text-slate-800">Validation et export du Quiz</h2>
              <p className="text-xs text-slate-500">
                Vérifiez la complétude de vos questions puis téléchargez votre gabarit Word prêt pour le CIF.
              </p>
            </div>

            {incompleteQuestions.length > 0 ? (
              <div className="p-5 bg-red-50 border border-red-200 rounded-2xl space-y-3">
                <div className="flex items-center gap-2 text-red-800 font-black text-xs uppercase tracking-wider">
                  <AlertCircle size={18} />
                  <span>{incompleteQuestions.length} question(s) incomplète(s) détectée(s)</span>
                </div>
                <ul className="space-y-2">
                  {incompleteQuestions.map(({ q, num, issues }) => (
                    <li key={q.id} className="flex items-center justify-between bg-white p-3 rounded-xl border border-red-100 text-xs">
                      <div>
                        <span className="font-black text-slate-800">Question n°{num} : </span>
                        <span className="text-red-600">{issues.join(' · ')}</span>
                      </div>
                      <button
                        onClick={() => { setSelectedId(q.id); setStep(2); }}
                        className="px-3 py-1 bg-red-100 hover:bg-red-200 text-red-800 font-bold rounded-lg"
                      >
                        Corriger
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center gap-3 text-emerald-800 text-sm font-bold">
                <CheckCircle2 size={22} className="text-emerald-600 shrink-0" />
                <span>Toutes vos questions ({questionsOnly.length}) sont complètes et conformes pour le passage dans QuizApp !</span>
              </div>
            )}
            {editorialWarnings.length > 0 && (
                <div className="p-5 bg-amber-50 border border-amber-200 rounded-2xl space-y-3">
                    <div className="flex items-center gap-2 text-amber-800 font-black text-xs uppercase tracking-wider">
                    <AlertTriangle size={18} />
                    <span>Contrôle éditorial — {editorialWarnings.length} point(s) d'attention (non bloquant)</span>
                    </div>
                    <ul className="space-y-2">
                    {editorialWarnings.map(({ q, num, warnings }) => (
                        <li key={q.id} className="flex items-center justify-between bg-white p-3 rounded-xl border border-amber-100 text-xs">
                        <div>
                            <span className="font-black text-slate-800">Question n°{num} : </span>
                            <span className="text-amber-800">{warnings.join(' · ')}</span>
                        </div>
                        <button
                            onClick={() => { setSelectedId(q.id); setStep(2); }}
                            className="px-3 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold rounded-lg shrink-0 ml-3"
                        >
                            Vérifier
                        </button>
                        </li>
                    ))}
                    </ul>
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <button
                onClick={handleExportDocx}
                className="py-4 px-6 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-2xl shadow-lg shadow-indigo-200 transition-all flex items-center justify-center gap-3 text-xs uppercase tracking-widest"
              >
                <FileText size={18} /> Télécharger le Gabarit Word (.docx)
              </button>
              <button
                onClick={handleExportXml}
                className="py-4 px-6 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-black rounded-2xl transition-all flex items-center justify-center gap-3 text-xs uppercase tracking-widest"
              >
                <FileCode2 size={18} className="text-slate-500" /> Télécharger en XML Moodle (.xml)
              </button>
            </div>
          </div>
        )}

        {/* PIED DE PAGE NAVIGATION ÉTAPES */}
        <div className="px-8 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between">
          <button
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            disabled={step === 1}
            className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border border-slate-200 bg-white text-slate-600 disabled:opacity-40 hover:bg-slate-100"
          >
            <ChevronLeft size={16} /> Précédent
          </button>
          <span className="text-xs font-bold text-slate-400">Étape {step} sur 4</span>
          <button
            onClick={() => setStep((s) => Math.min(4, s + 1))}
            disabled={step === 4}
            className="px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 bg-slate-800 text-white disabled:opacity-40 hover:bg-slate-900"
          >
            Suivant <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}