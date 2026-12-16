import React, { useState, useRef } from 'react';
import {
  UploadCloud, FileText, Check, AlertCircle,
  Folder, Info, MessageCircle, FileCode, Shuffle, Trash2,
  Download
} from 'lucide-react';
import pdfMake from 'pdfmake/build/pdfmake';
import * as pdfFonts from 'pdfmake/build/vfs_fonts';

import gabaritWord from '../Quiz_app/DA-WB_Gabarit.docx?url';

// Compatibilité Vite avec toutes les versions de pdfmake (0.2.x et 0.3.x)
const vfs =
  pdfFonts?.pdfMake?.vfs ||
  pdfFonts?.default?.pdfMake?.vfs ||
  pdfFonts?.vfs ||
  pdfFonts?.default;
if (vfs) pdfMake.vfs = vfs;

// --- UTILITAIRES DE PARSING XML MOODLE ---

/** Récupère le texte d'un enfant direct <tag><text>...</text></tag> */
const getDirectChild = (parent, tagName) => {
  for (let i = 0; i < parent.childNodes.length; i++) {
    if (parent.childNodes[i].nodeName === tagName) return parent.childNodes[i];
  }
  return null;
};

/** Résout les images embarquées en base64 (@@PLUGINFILE@@/...) dans un bloc Moodle */
const resolvePluginFiles = (containerNode, html) => {
  if (!containerNode || !html || !html.includes('@@PLUGINFILE@@')) return html;
  const files = containerNode.getElementsByTagName('file');
  let resolved = html;

  for (let i = 0; i < files.length; i++) {
    const fileNode = files[i];
    const name = fileNode.getAttribute('name');
    const base64 = fileNode.textContent?.trim();
    if (!name || !base64) continue;

    const ext = name.split('.').pop()?.toLowerCase();
    const mimeMap = {
      png: 'image/png',
      jpg: 'image/jpeg',
      jpeg: 'image/jpeg',
      gif: 'image/gif',
      svg: 'image/svg+xml',
      webp: 'image/webp',
    };
    const mime = mimeMap[ext] || 'application/octet-stream';
    const dataUri = `data:${mime};base64,${base64}`;

    resolved = resolved
      .split(`@@PLUGINFILE@@/${encodeURIComponent(name)}`).join(dataUri)
      .split(`@@PLUGINFILE@@/${name}`).join(dataUri);
  }
  return resolved;
};

const getMoodleHtml = (parentNode, tagName) => {
  const container = getDirectChild(parentNode, tagName);
  if (!container) return '';
  const textNode = getDirectChild(container, 'text');
  const raw = textNode ? textNode.textContent.trim() : '';
  return resolvePluginFiles(container, raw);
};

const getMoodleText = (parentNode, tagName) => {
  const container = getDirectChild(parentNode, tagName);
  if (!container) return '';
  const textNode = getDirectChild(container, 'text');
  return textNode ? textNode.textContent.trim() : container.textContent.trim();
};

const formatNumber = (val) => {
  const num = Number(val);
  if (Number.isNaN(num)) return val;
  return Number(num.toFixed(2));
};

/** Parse un fichier XML issu d'une banque de questions Moodle */
const parseMoodleXml = (xmlString) => {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlString, 'text/xml');

  if (xmlDoc.querySelector('parsererror')) {
    throw new Error('Le fichier XML est mal formé ou illisible.');
  }

  const questionNodes = xmlDoc.getElementsByTagName('question');
  if (questionNodes.length === 0) {
    throw new Error('Aucune balise <question> détectée dans ce fichier XML.');
  }

  const items = [];

  for (let i = 0; i < questionNodes.length; i++) {
    const qNode = questionNodes[i];
    const type = qNode.getAttribute('type') || 'unknown';

    // 1. CATÉGORIE
    if (type === 'category') {
      const fullPath = getMoodleText(qNode, 'category');
      const shortName = fullPath.split('/').filter(Boolean).pop() || fullPath;
      const infoHtml = getMoodleHtml(qNode, 'info');

      items.push({
        id: `cat_${i}`,
        type: 'category',
        title: shortName,
        fullPath,
        data: { text: infoHtml },
      });
      continue;
    }

    const name = getMoodleText(qNode, 'name') || `Élément ${i + 1}`;
    const qText = getMoodleHtml(qNode, 'questiontext');

    // 2. DESCRIPTION / CONSIGNE
    if (type === 'description') {
      items.push({
        id: `desc_${i}_${name}`,
        type: 'description',
        title: name,
        data: { text: qText },
      });
      continue;
    }

    // 3. QUESTIONS (multichoice, truefalse, et repli générique)
    const fGeneral = getMoodleHtml(qNode, 'generalfeedback');
    const qPoint = formatNumber(getMoodleText(qNode, 'defaultgrade') || '1');
    const shuffleRaw = getMoodleText(qNode, 'shuffleanswers').toLowerCase();
    const shuffleAnswers = shuffleRaw === 'true' || shuffleRaw === '1';

    let qType = type.toUpperCase();
    let fCorrect = getMoodleHtml(qNode, 'correctfeedback');
    let fPartial = getMoodleHtml(qNode, 'partiallycorrectfeedback');
    let fIncorrect = getMoodleHtml(qNode, 'incorrectfeedback');
    const props = [];

    if (type === 'multichoice') {
      const isSingle = getMoodleText(qNode, 'single').toLowerCase() === 'true';
      qType = isSingle ? 'QCU' : 'QCM';
    } else if (type === 'truefalse') {
      qType = 'TF';
    }

    // Extraction des <answer>
    for (let c = 0; c < qNode.childNodes.length; c++) {
      const child = qNode.childNodes[c];
      if (child.nodeName !== 'answer') continue;

      const fraction = formatNumber(child.getAttribute('fraction') || '0');
      const textNode = getDirectChild(child, 'text');
      let ansText = resolvePluginFiles(child, textNode ? textNode.textContent.trim() : '');
      const ansFeedback = getMoodleHtml(child, 'feedback');

      if (qType === 'TF') {
        if (ansText.toLowerCase() === 'true') ansText = 'Vrai';
        if (ansText.toLowerCase() === 'false') ansText = 'Faux';
        if (fraction > 0 && ansFeedback) fCorrect = ansFeedback;
        if (fraction <= 0 && ansFeedback) fIncorrect = ansFeedback;
      }

      props.push({
        text: ansText,
        fraction,
        feedback: qType === 'TF' ? '' : ansFeedback,
      });
    }

    items.push({
      id: `q_${i}_${name}`,
      type: 'question',
      title: name,
      data: {
        qText,
        qType,
        qPoint,
        shuffleAnswers,
        fGeneral,
        fCorrect,
        fPartial,
        fIncorrect,
        props,
      },
    });
  }

  return items;
};

// --- COMPOSANT DE PRÉVISUALISATION (ISOLÉ DE QuizApp.jsx + ADAPTÉ PRINT) ---
function PreviewItem({ item, indexNumber, showCategoryPath, showReviewBox }) {
  if (item.type === 'category') {
    return (
      <div className="bg-slate-800 text-white p-3.5 rounded-xl flex flex-col gap-1 shadow-sm">
        <div className="flex items-center gap-3">
          <Folder size={18} className="text-blue-400 shrink-0" />
          <span className="font-bold text-sm">{item.title}</span>
        </div>
        {showCategoryPath && item.fullPath && (
          <p className="text-[11px] text-slate-300 font-mono pl-7 break-all">{item.fullPath}</p>
        )}
        {item.data?.text && (
          <div
            className="text-xs text-slate-300 pl-7 mt-1"
            dangerouslySetInnerHTML={{ __html: item.data.text }}
          />
        )}
      </div>
    );
  }

  if (item.type === 'description') {
    return (
      <div className="bg-blue-50 border border-blue-200 p-5 rounded-xl shadow-sm">
        <div className="flex items-center justify-between gap-2 mb-3 text-blue-700">
          <div className="flex items-center gap-2">
            <Info size={16} />
            <span className="font-black text-xs uppercase tracking-widest">Description</span>
          </div>
          <span className="text-[10px] font-mono font-bold text-blue-500">{item.title}</span>
        </div>
        <div
          className="text-sm text-slate-700 moodle-html"
          dangerouslySetInnerHTML={{ __html: item.data.text }}
        />
      </div>
    );
  }

  const {
    qText, qType, qPoint, shuffleAnswers,
    fGeneral, fCorrect, fPartial, fIncorrect, props,
  } = item.data;

  const stripHtml = (s) => (s ? s.replace(/<[^>]+>/g, '').trim() : '');
  const showCorrect = fCorrect && stripHtml(fCorrect) !== 'Votre réponse est correcte.';
  const showPartial = fPartial && stripHtml(fPartial) !== 'Votre réponse est partiellement correcte.' && qType !== 'TF';
  const showIncorrect = fIncorrect && stripHtml(fIncorrect) !== 'Votre réponse est incorrecte.';
  const hasAnyFeedback = fGeneral || showCorrect || showPartial || showIncorrect;

  return (
    <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-sm">
      {/* En-tête de la question */}
      <div className="flex mb-4 border-b border-slate-100 pb-3">
        <div className="flex items-center w-full justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            {indexNumber && (
              <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-black">
                Question {indexNumber}
              </span>
            )}
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 font-mono">
              {item.title}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {shuffleAnswers && (
              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-500 flex items-center gap-1">
                <Shuffle size={10} /> Mélangé
              </span>
            )}
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
              {qType === 'TF' ? 'VRAI/FAUX' : qType}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">
              {qPoint} Point{Number(qPoint) > 1 ? 's' : ''}
            </span>
          </div>
        </div>
      </div>

      {/* Énoncé */}
      <div
        className="text-sm text-slate-800 font-medium mb-4 moodle-html"
        dangerouslySetInnerHTML={{ __html: qText }}
      />

      {/* Propositions */}
      {props.length > 0 && (
        <div className="space-y-2 mb-5">
          {props.map((p, i) => {
            const frac = Number(p.fraction);
            let bgColor = 'bg-slate-50 border-slate-200';
            let badgeColor = 'bg-slate-200 text-slate-600';

            if (frac > 0) {
              bgColor = 'bg-emerald-50 border-emerald-200';
              badgeColor = 'bg-emerald-100 text-emerald-700';
            } else if (frac < 0) {
              bgColor = 'bg-red-50 border-red-200';
              badgeColor = 'bg-red-100 text-red-700';
            }

            return (
              <div key={i} className={`flex flex-col border rounded-lg ${bgColor}`}>
                <div className="flex items-center gap-3 pl-3 pr-2">
                  <div className="shrink-0">
                    {qType === 'QCM' ? (
                      <div className={`w-4 h-4 rounded border ${frac > 0 ? 'bg-emerald-500 border-emerald-600' : 'bg-white border-slate-300'}`} />
                    ) : (
                      <div className={`w-4 h-4 rounded-full border ${frac > 0 ? 'bg-emerald-500 border-emerald-600' : 'bg-white border-slate-300'}`} />
                    )}
                  </div>
                  <div
                    className="flex-1 text-sm text-slate-700 py-2 moodle-html"
                    dangerouslySetInnerHTML={{ __html: p.text }}
                  />
                  <span className={`text-[10px] font-bold px-2 py-1 rounded-md shrink-0 ${badgeColor}`}>
                    {frac > 0 ? `+${p.fraction}` : p.fraction}%
                  </span>
                </div>
                {p.feedback && (
                  <div
                    className="text-xs text-slate-600 border-t border-slate-200/60 px-3 py-1.5 bg-white/50 italic moodle-html"
                    dangerouslySetInnerHTML={{ __html: p.feedback }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Feedbacks */}
      {hasAnyFeedback && (
        <div className="bg-slate-50 p-4 rounded-lg text-xs space-y-2.5 border border-slate-100">
          <h4 className="font-black text-slate-400 uppercase tracking-widest flex items-center gap-1.5 mb-2">
            <MessageCircle size={14} /> Feedbacks
          </h4>
          {fGeneral && (
            <div className="grid grid-cols-[75px_1fr] gap-3">
              <span className="font-bold text-slate-500">Général</span>
              <div className="text-slate-700 moodle-html" dangerouslySetInnerHTML={{ __html: fGeneral }} />
            </div>
          )}
          {showCorrect && (
            <div className="grid grid-cols-[160px_1fr] gap-3">
              <span className="font-bold text-emerald-600">Pour réponse correcte :</span>
              <div className="text-emerald-800 moodle-html" dangerouslySetInnerHTML={{ __html: fCorrect }} />
            </div>
          )}
          {showPartial && (
            <div className="grid grid-cols-[160px_1fr] gap-3">
              <span className="font-bold text-amber-600">Pour réponse partiellement correcte :</span>
              <div className="text-amber-800 moodle-html" dangerouslySetInnerHTML={{ __html: fPartial }} />
            </div>
          )}
          {showIncorrect && (
            <div className="grid grid-cols-[160px_1fr] gap-3">
              <span className="font-bold text-red-600">Pour réponse incorrecte :</span>
              <div className="text-red-800 moodle-html" dangerouslySetInnerHTML={{ __html: fIncorrect }} />
            </div>
          )}
        </div>
      )}

      {/* Encart optionnel pour annotations papier / PDF */}
      {showReviewBox && (
        <div className="mt-4 pt-3 border-t border-dashed border-slate-300">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Commentaires / Demandes de modifications :
          </span>
          <div className="h-12 mt-1 rounded border border-dashed border-slate-200 bg-slate-50/40" />
        </div>
      )}
    </div>
  );
}

// --- CONVERTISSEUR HTML MOODLE -> PDFMAKE ---
const extractInlineRuns = (node, style = {}) => {
  const runs = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = child.textContent.replace(/\s+/g, ' ');
      if (txt) runs.push({ text: txt, ...style });
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;

    const tag = child.tagName.toLowerCase();
    if (tag === 'br') {
      runs.push({ text: '\n' });
      return;
    }
    const nextStyle = { ...style };
    if (tag === 'b' || tag === 'strong') nextStyle.bold = true;
    if (tag === 'i' || tag === 'em') nextStyle.italics = true;
    if (tag === 'u') nextStyle.decoration = 'underline';
    if (tag === 'sup') nextStyle.sup = true;
    if (tag === 'sub') nextStyle.sub = true;

    runs.push(...extractInlineRuns(child, nextStyle));
  });
  return runs;
};

const htmlToPdfMake = (html, baseStyle = {}) => {
  if (!html) return [];
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstChild;
  const blocks = [];

  const flushInline = (inlineNodes) => {
    const cleaned = inlineNodes.filter((r) => r.text !== undefined);
    if (cleaned.length > 0) {
      blocks.push({ text: cleaned, ...baseStyle, margin: [0, 0, 0, 3] });
    }
  };

  let pendingInline = [];

  const walkBlock = (container) => {
    container.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = child.textContent.replace(/\s+/g, ' ');
        if (txt.trim()) pendingInline.push({ text: txt, ...baseStyle });
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      const tag = child.tagName.toLowerCase();

      if (tag === 'img') {
        flushInline(pendingInline);
        pendingInline = [];
        const src = child.getAttribute('src') || '';
        if (src.startsWith('data:image/')) {
          blocks.push({ image: src, fit: [450, 240], margin: [0, 4, 0, 6] });
        }
        return;
      }

      if (tag === 'ul' || tag === 'ol') {
        flushInline(pendingInline);
        pendingInline = [];
        const listItems = Array.from(child.children)
          .filter((li) => li.tagName.toLowerCase() === 'li')
          .map((li) => ({ text: extractInlineRuns(li, baseStyle), margin: [0, 1, 0, 2] }));
        if (listItems.length > 0) {
          blocks.push({
            [tag]: listItems,
            type: tag === 'ul' ? 'disc' : undefined,
            margin: [10, 2, 0, 5],
          });
        }
        return;
      }

      if (tag === 'table') {
        flushInline(pendingInline);
        pendingInline = [];
        const rows = Array.from(child.querySelectorAll('tr'));
        const body = rows.map((tr) =>
          Array.from(tr.children)
            .filter((cell) => ['td', 'th'].includes(cell.tagName.toLowerCase()))
            .map((cell) => {
              const isHeader = cell.tagName.toLowerCase() === 'th';
              const cellStyle = { ...baseStyle, bold: isHeader || baseStyle.bold, fontSize: (baseStyle.fontSize || 10) - 0.5 };
              const runs = extractInlineRuns(cell, cellStyle);
              const cellObj = {
                text: runs.length > 0 ? runs : '',
                fillColor: isHeader ? '#f1f5f9' : undefined,
                margin: [3, 2, 3, 2],
              };
              const colSpan = Number(cell.getAttribute('colspan'));
              if (colSpan > 1) cellObj.colSpan = colSpan;
              return cellObj;
            })
        ).filter((r) => r.length > 0);

        if (body.length > 0) {
          // Harmonise le nombre de colonnes si besoin
          const maxCols = Math.max(...body.map((r) => r.reduce((acc, c) => acc + (c.colSpan || 1), 0)));
          body.forEach((r) => {
            const count = r.reduce((acc, c) => acc + (c.colSpan || 1), 0);
            for (let k = count; k < maxCols; k++) r.push({ text: '' });
          });

          blocks.push({
            table: { widths: Array(maxCols).fill('*'), body },
            layout: {
              hLineWidth: () => 0.5,
              vLineWidth: () => 0.5,
              hLineColor: () => '#cbd5e1',
              vLineColor: () => '#cbd5e1',
            },
            margin: [0, 4, 0, 6],
          });
        }
        return;
      }

      if (tag === 'p' || tag === 'div') {
        flushInline(pendingInline);
        pendingInline = [];
        // Si le div contient des sous-blocs (ul, p, div, img), on descend dedans
        const hasBlockChildren = Array.from(child.children).some((c) =>
          ['p', 'div', 'ul', 'ol', 'img', 'table'].includes(c.tagName.toLowerCase())
        );
        if (hasBlockChildren) {
          walkBlock(child);
        } else {
          const runs = extractInlineRuns(child, baseStyle);
          if (runs.length > 0) blocks.push({ text: runs, ...baseStyle, margin: [0, 0, 0, 4] });
        }
        return;
      }

      pendingInline.push(...extractInlineRuns(child, baseStyle));
    });
  };

  walkBlock(root);
  flushInline(pendingInline);
  // Supprime la marge basse du dernier bloc pour éviter un padding excessif dans les cellules
  if (blocks.length > 0 && blocks[blocks.length - 1].margin) {
    blocks[blocks.length - 1].margin[3] = 0;
  }

  return blocks;
};

// --- CONVERTISSEUR HTML MOODLE -> DOCX ---
const extractDocxRuns = (node, style = {}) => {
  const runs = [];
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const txt = child.textContent.replace(/\s+/g, ' ');
      if (txt) {
        runs.push(
          new TextRun({
            text: txt,
            font: 'Segoe UI Symbol',
            size: style.size || 20, // 20 = 10pt
            bold: style.bold || false,
            italics: style.italics || false,
            underline: style.underline ? {} : undefined,
            superScript: style.sup || false,
            subScript: style.sub || false,
            color: style.color || '1E293B',
          })
        );
      }
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;

    const tag = child.tagName.toLowerCase();
    if (tag === 'br') {
      runs.push(new TextRun({ break: 1 }));
      return;
    }

    const nextStyle = { ...style };
    if (tag === 'b' || tag === 'strong') nextStyle.bold = true;
    if (tag === 'i' || tag === 'em') nextStyle.italics = true;
    if (tag === 'u') nextStyle.underline = true;
    if (tag === 'sup') nextStyle.sup = true;
    if (tag === 'sub') nextStyle.sub = true;

    runs.push(...extractDocxRuns(child, nextStyle));
  });
  return runs;
};

const htmlToDocxParagraphs = (html, baseStyle = {}) => {
  if (!html) return [new Paragraph({ text: '' })];
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstChild;
  const paragraphs = [];
  let pendingRuns = [];

  const flushRuns = () => {
    if (pendingRuns.length > 0) {
      paragraphs.push(new Paragraph({ children: pendingRuns, spacing: { after: 60 } }));
      pendingRuns = [];
    }
  };

  const walk = (container) => {
    container.childNodes.forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const txt = child.textContent.replace(/\s+/g, ' ');
        if (txt.trim()) {
          pendingRuns.push(
            new TextRun({
              text: txt,
              font: 'Segoe UI Symbol',
              size: baseStyle.size || 20,
              color: baseStyle.color || '1E293B',
              bold: baseStyle.bold || false,
              italics: baseStyle.italics || false,
            })
          );
        }
        return;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) return;

      const tag = child.tagName.toLowerCase();

      if (tag === 'ul' || tag === 'ol') {
        flushRuns();
        Array.from(child.children)
          .filter((li) => li.tagName.toLowerCase() === 'li')
          .forEach((li) => {
            paragraphs.push(
              new Paragraph({
                children: extractDocxRuns(li, baseStyle),
                bullet: { level: 0 },
                spacing: { after: 40 },
              })
            );
          });
        return;
      }

      if (tag === 'table') {
        flushRuns();
        const trs = Array.from(child.querySelectorAll('tr'));
        const tableRows = trs
          .map((tr) => {
            const cells = Array.from(tr.children)
              .filter((c) => ['td', 'th'].includes(c.tagName.toLowerCase()))
              .map((cell) => {
                const isHeader = cell.tagName.toLowerCase() === 'th';
                const colSpan = Number(cell.getAttribute('colspan')) || 1;
                return new TableCell({
                  columnSpan: colSpan > 1 ? colSpan : undefined,
                  shading: isHeader ? { type: ShadingType.CLEAR, fill: 'F1F5F9' } : undefined,
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
                  },
                  margins: { top: 60, bottom: 60, left: 80, right: 80 },
                  children: [
                    new Paragraph({
                      children: extractDocxRuns(cell, { ...baseStyle, bold: isHeader || baseStyle.bold }),
                    }),
                  ],
                });
              });
            return cells.length > 0 ? new TableRow({ children: cells }) : null;
          })
          .filter(Boolean);

        if (tableRows.length > 0) {
          paragraphs.push(
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: tableRows,
            }),
            // Paragraphe vide obligatoire après un tableau imbriqué dans Word (sinon fichier corrompu)
            new Paragraph({ text: '', spacing: { after: 40 } })
          );
        }
        return;
      }

      if (tag === 'p' || tag === 'div') {
        flushRuns();
        const hasBlockChildren = Array.from(child.children).some((c) =>
          ['p', 'div', 'ul', 'ol'].includes(c.tagName.toLowerCase())
        );
        if (hasBlockChildren) {
          walk(child);
        } else {
          const runs = extractDocxRuns(child, baseStyle);
          if (runs.length > 0) {
            paragraphs.push(new Paragraph({ children: runs, spacing: { after: 60 } }));
          }
        }
        return;
      }

      pendingRuns.push(...extractDocxRuns(child, baseStyle));
    });
  };

  walk(root);
  flushRuns();
  return paragraphs.length > 0 ? paragraphs : [new Paragraph({ text: '' })];
};

const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const W14_NS = 'http://schemas.microsoft.com/office/word/2010/wordml';

// Chargement asynchrone de JSZip (identique à QuizApp.jsx)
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

const getRawWordText = (node) => {
  if (!node) return '';
  const tNodes = node.getElementsByTagName('w:t');
  let str = '';
  for (let i = 0; i < tNodes.length; i++) str += tNodes[i].textContent;
  return str;
};

/** Coche ou décoche la N-ième case à cocher Word (legacy w:checkBox ou moderne w14:checkbox) */
const setWordCheckbox = (xmlDoc, containerNode, index, isChecked) => {
  const val = isChecked ? '1' : '0';

  // 1. Cases à cocher classiques Word (w:checkBox)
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

  // 2. Cases à cocher modernes Word (w14:checkbox dans un w:sdt)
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

/** Garantit des IDs uniques sur les signets et contrôles clonés (évite toute erreur à l'ouverture dans Word) */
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

/** Remplace le texte simple d'une cellule en conservant exactement son style d'origine (police, taille, couleur) */
const setCellPlainText = (xmlDoc, cellNode, text) => {
  if (!cellNode) return;
  const firstP = cellNode.getElementsByTagName('w:p')[0];
  const pPrTemplate = firstP?.getElementsByTagName('w:pPr')[0]?.cloneNode(true) || null;
  const rPrTemplate = firstP?.getElementsByTagName('w:rPr')[0]?.cloneNode(true) || null;

  Array.from(cellNode.childNodes).forEach((child) => {
    if (child.nodeName !== 'w:tcPr') cellNode.removeChild(child);
  });

  const p = xmlDoc.createElementNS(W_NS, 'w:p');
  if (pPrTemplate) p.appendChild(pPrTemplate);

  const r = xmlDoc.createElementNS(W_NS, 'w:r');
  if (rPrTemplate) r.appendChild(rPrTemplate);

  const t = xmlDoc.createElementNS(W_NS, 'w:t');
  t.setAttribute('xml:space', 'preserve');
  t.textContent = text;

  r.appendChild(t);
  p.appendChild(r);
  cellNode.appendChild(p);
};

/** Construit un <w:r> Word à partir d'un texte et d'un style inline */
const createWordRun = (xmlDoc, text, style, baseRPr) => {
  const r = xmlDoc.createElementNS(W_NS, 'w:r');
  const rPr = baseRPr ? baseRPr.cloneNode(true) : xmlDoc.createElementNS(W_NS, 'w:rPr');

  // Remplace la couleur grise des placeholders du gabarit par du noir lisible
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

/** Injecte du HTML Moodle (gras, italique, exposant, listes, tableaux) dans une cellule du gabarit */
const setCellHtml = (xmlDoc, cellNode, html, bulletNumId = null) => {
  if (!cellNode) return;

  const firstP = cellNode.getElementsByTagName('w:p')[0];
  const pPrTemplate = firstP?.getElementsByTagName('w:pPr')[0]?.cloneNode(true) || null;
  const rPrTemplate = firstP?.getElementsByTagName('w:rPr')[0]?.cloneNode(true) || null;

  // Purge les paragraphes existants en gardant <w:tcPr> (bordures, fond, largeurs)
  Array.from(cellNode.childNodes).forEach((child) => {
    if (child.nodeName !== 'w:tcPr') cellNode.removeChild(child);
  });

  if (!html || !html.trim()) {
    const emptyP = xmlDoc.createElementNS(W_NS, 'w:p');
    if (pPrTemplate) emptyP.appendChild(pPrTemplate.cloneNode(true));
    cellNode.appendChild(emptyP);
    return;
  }

    // Supprime les <br> (et éventuels espaces/&nbsp;) placés juste avant une liste <ul> ou <ol>
  const cleanedHtml = html.replace(
    /(?:<br\s*\/?>\s*(?:&nbsp;|\u00a0)?\s*)+(?=(?:<\/(?:p|div|span)>\s*)*<(?:ul|ol)\b)/gi,
    ''
  );
  const parsedHtml = new DOMParser().parseFromString(`<div>${cleanedHtml}</div>`, 'text/html');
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
          appendInlineRuns(child.parentNode === container ? { childNodes: [child] } : child, ensureParagraph());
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
          ['p', 'div', 'ul', 'ol', 'table'].includes(c.tagName.toLowerCase())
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

  // Règle OOXML obligatoire : une cellule doit toujours se terminer par un <w:p>
  if (!cellNode.lastChild || cellNode.lastChild.nodeName !== 'w:p') {
    const endP = xmlDoc.createElementNS(W_NS, 'w:p');
    cellNode.appendChild(endP);
  }
};

// --- APPLICATION PRINCIPALE : XML MOODLE -> PDF RELECTURE ---
export default function XMLtoPDFApp() {
  const [fileName, setFileName] = useState('');
  const [documentTitle, setDocumentTitle] = useState('');
  const [items, setItems] = useState([]);
  const [error, setError] = useState(null);
  const [isDragging, setIsDragging] = useState(false);

  // Options de mise en page pour les relecteurs
  const [hideParentCategories, setHideParentCategories] = useState(true);
  const [sortMode, setSortMode] = useState('name'); // 'category' | 'name'
  const [showCategoryPath, setShowCategoryPath] = useState(false);
  const [showReviewBox, setShowReviewBox] = useState(false);

  const fileInputRef = useRef(null);

  const handleFile = async (selectedFile) => {
    if (!selectedFile) return;
    if (!selectedFile.name.toLowerCase().endsWith('.xml')) {
      setError('Veuillez importer un fichier XML Moodle (.xml).');
      return;
    }

    setError(null);
    try {
      const text = await selectedFile.text();
      const parsed = parseMoodleXml(text);
      setItems(parsed);
      setFileName(selectedFile.name);
      // Récupère uniquement les catégories qui contiennent des questions/descriptions
      const activePaths = parsed
        .filter((it, idx) => it.type === 'category' && parsed[idx + 1]?.type !== 'category')
        .map((it) => it.fullPath.split('/').filter(Boolean));

      let detectedTitle = selectedFile.name.replace(/\.xml$/i, '');

      if (activePaths.length === 1) {
        // Cas simple : une seule banque active
        detectedTitllocale = activePaths[0][activePaths[0].length - 1];
      } else if (activePaths.length > 1) {
        // Cas multi sous-banques : on prend le dernier segment commun à tous les chemins
        let common = activePaths[0];
        for (let i = 1; i < activePaths.length; i++) {
          let j = 0;
          while (j < common.length && j < activePaths[i].length && common[j] === activePaths[i][j]) {
            j++;
          }
          common = common.slice(0, j);
        }
        if (common.length > 0) detectedTitle = common[common.length - 1];
      }

      setDocumentTitle(detectedTitle);
    } catch (err) {
      setItems([]);
      setFileName('');
      setError(err.message || 'Erreur lors de la lecture du fichier XML.');
    }
  };

  const resetAll = () => {
    setItems([]);
    setFileName('');
    setDocumentTitle('');
    setError(null);
  };

  const drawMarker = (isQcm, isCorrect) => {
  if (isQcm) {
    const shapes = [
      {
        type: 'rect',
        x: 1,
        y: 1,
        w: 10,
        h: 10,
        r: 2, // coins arrondis
        color: isCorrect ? '#10b981' : '#ffffff',
        lineColor: isCorrect ? '#059669' : '#94a3b8',
        lineWidth: 1,
      },
    ];
    if (isCorrect) {
      shapes.push({
        type: 'polyline',
        lineWidth: 1.5,
        lineColor: '#ffffff',
        points: [
          { x: 3.5, y: 6.2 },
          { x: 5.3, y: 8 },
          { x: 8.5, y: 4 },
        ],
      });
    }
    return { canvas: shapes, width: 12 };
  }

  // QCU ou Vrai/Faux (bouton radio)
  const shapes = [
    {
      type: 'ellipse',
      x: 6,
      y: 6,
      r1: 5,
      r2: 5,
      color: isCorrect ? '#10b981' : '#ffffff',
      lineColor: isCorrect ? '#059669' : '#94a3b8',
      lineWidth: 1,
    },
  ];
  if (isCorrect) {
    shapes.push({
      type: 'ellipse',
      x: 6,
      y: 6,
      r1: 2,
      r2: 2,
      color: '#ffffff',
    });
  }
  return { canvas: shapes, width: 12 };
};

const handleExportDocx = async () => {
  if (visibleItems.length === 0) return;

  try {
    const JSZip = await loadJSZip();
    const response = await fetch(gabaritWord);
    const arrayBuffer = await response.arrayBuffer();
    const zip = await JSZip.loadAsync(arrayBuffer);

    const docXmlStr = await zip.file('word/document.xml').async('text');
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(docXmlStr, 'text/xml');

    // Récupère un ID de liste à puces natif du gabarit (si présent) pour compatibilité QuizApp
    let bulletNumId = null;
    const numFile = zip.file('word/numbering.xml');
    if (numFile) {
      const numXml = parser.parseFromString(await numFile.async('text'), 'text/xml');
      const firstNum = numXml.getElementsByTagName('w:num')[0];
      if (firstNum) bulletNumId = firstNum.getAttribute('w:numId');
    }

    // 1. Repérage du tableau modèle ("Code" dans la 1re cellule)
    const tables = Array.from(xmlDoc.getElementsByTagName('w:tbl'));
    const templateTable = tables.find((tbl) => {
      const firstRow = tbl.getElementsByTagName('w:tr')[0];
      const firstCell = firstRow?.getElementsByTagName('w:tc')[0];
      return getRawWordText(firstCell).toLowerCase().includes('code');
    });

    if (!templateTable) {
      throw new Error('Tableau modèle introuvable dans DA-WB_Gabarit.docx.');
    }

    // Repérage du paragraphe titre "Question n°1" juste au-dessus du tableau
    let templateTitleP = templateTable.previousSibling;
    while (templateTitleP && templateTitleP.nodeName !== 'w:p') {
      templateTitleP = templateTitleP.previousSibling;
    }
    const hasQuestionTitle =
      templateTitleP && getRawWordText(templateTitleP).toLowerCase().includes('question');

    const parentNode = templateTable.parentNode;
    const insertAnchor = templateTable.nextSibling;
    const idCounter = { current: 5000 };
    const stripHtml = (s) => (s ? s.replace(/<[^>]+>/g, '').trim() : '');

    // 2. Injection des éléments à la place du modèle
    let qNum = 0;

    visibleItems.forEach((item) => {
      // Catégorie ou Description : insérée en paragraphe simple hors tableau (ignorée par QuizApp)
      if (item.type === 'category' || item.type === 'description') {
        const p = xmlDoc.createElementNS(W_NS, 'w:p');
        const label =
          item.type === 'category'
            ? `Catégorie : ${item.title}`
            : `Description (${item.title}) : ${stripHtml(item.data.text)}`;
        p.appendChild(createWordRun(xmlDoc, label, { bold: true, color: '005F69' }, null));
        parentNode.insertBefore(p, insertAnchor);
        return;
      }

      // Question : clonage du titre + du tableau officiel
      qNum += 1;
      const { qText, qType, qPoint, shuffleAnswers, fGeneral, fCorrect, fPartial, fIncorrect, props } = item.data;

      if (hasQuestionTitle) {
        const titleClone = templateTitleP.cloneNode(true);
        const tNodes = titleClone.getElementsByTagName('w:t');
        if (tNodes.length > 0) {
          tNodes[0].textContent = `Question n°${qNum}`;
          for (let i = 1; i < tNodes.length; i++) tNodes[i].textContent = '';
        }
        parentNode.insertBefore(titleClone, insertAnchor);
      }

      const tblClone = templateTable.cloneNode(true);
      deduplicateWordIds(tblClone, idCounter);

      const rows = Array.from(tblClone.getElementsByTagName('w:tr'));

      // Ligne 1 : Code
      const row0Cells = rows[0]?.getElementsByTagName('w:tc');
      if (row0Cells?.[1]) setCellPlainText(xmlDoc, row0Cells[1], item.title);

      // Ligne 2 : Point(s)
      const row1Cells = rows[1]?.getElementsByTagName('w:tc');
      if (row1Cells?.[3]) setCellPlainText(xmlDoc, row1Cells[3], String(qPoint));

      // Ligne 3 : Type (Multiple / Unique / Vrai-faux) + Mélange (Oui / Non)
      const row2Cells = rows[2]?.getElementsByTagName('w:tc');
      if (row2Cells?.[1]) {
        setWordCheckbox(xmlDoc, row2Cells[1], 0, qType === 'QCM');
        setWordCheckbox(xmlDoc, row2Cells[1], 1, qType === 'QCU');
        setWordCheckbox(xmlDoc, row2Cells[1], 2, qType === 'TF');
      }
      if (row2Cells?.length >= 2) {
        const shuffleCell = row2Cells[row2Cells.length - 1];
        setWordCheckbox(xmlDoc, shuffleCell, 0, shuffleAnswers);
        setWordCheckbox(xmlDoc, shuffleCell, 1, !shuffleAnswers);
      }

      // Ligne 4 : Énoncé
      const row3Cells = rows[3]?.getElementsByTagName('w:tc');
      if (row3Cells?.[1]) setCellHtml(xmlDoc, row3Cells[1], qText, bulletNumId);

      // Repérage de la ligne Feedback
      let feedbackIdx = -1;
      for (let r = rows.length - 1; r >= 5; r--) {
        const c0 = rows[r].getElementsByTagName('w:tc')[0];
        if (c0 && getRawWordText(c0).toLowerCase().includes('feedback')) {
          feedbackIdx = r;
          break;
        }
      }

      // Lignes Propositions (6 à feedbackIdx - 1)
      if (feedbackIdx > 6) {
        const feedbackRow = rows[feedbackIdx];
        const propTemplateRow = rows[6].cloneNode(true);

        // Supprime les 5 lignes d'exemple du gabarit
        for (let r = 6; r < feedbackIdx; r++) {
          tblClone.removeChild(rows[r]);
        }

        // Recrée exactement le bon nombre de propositions
        props.forEach((p) => {
          const pRow = propTemplateRow.cloneNode(true);
          deduplicateWordIds(pRow, idCounter);
          const pCells = pRow.getElementsByTagName('w:tc');
          const isGood = Number(p.fraction) > 0;

          if (pCells[0]) setWordCheckbox(xmlDoc, pCells[0], 0, isGood);
          if (pCells[1]) setCellHtml(xmlDoc, pCells[1], p.text, bulletNumId);
          if (pCells[2]) setCellPlainText(xmlDoc, pCells[2], String(p.fraction));

          tblClone.insertBefore(pRow, feedbackRow);
        });

        // Lignes Feedback
        const fbEntries = [];
        if (fGeneral) fbEntries.push({ label: 'Explication', html: fGeneral });
        if (fCorrect && stripHtml(fCorrect) !== 'Votre réponse est correcte.') fbEntries.push({ label: 'Pour réponse correcte :', html: fCorrect });
        if (fPartial && stripHtml(fPartial) !== 'Votre réponse est partiellement correcte.' && qType !== 'TF') fbEntries.push({ label: 'Pour réponse partiellement correcte :', html: fPartial });
        if (fIncorrect && stripHtml(fIncorrect) !== 'Votre réponse est incorrecte.') fbEntries.push({ label: 'Pour réponse incorrecte :', html: fIncorrect });
        if (fbEntries.length === 0) fbEntries.push({ label: 'Explication', html: '' });

        const fbTemplateRow = feedbackRow.cloneNode(true);

        fbEntries.forEach((fb, idx) => {
          const targetRow = idx === 0 ? feedbackRow : fbTemplateRow.cloneNode(true);
          const fbCells = targetRow.getElementsByTagName('w:tc');

          // Fusion verticale de la 1re colonne "Feedback :" si plusieurs feedbacks
          if (fbEntries.length > 1 && fbCells[0]) {
            let tcPr = fbCells[0].getElementsByTagName('w:tcPr')[0];
            if (!tcPr) {
              tcPr = xmlDoc.createElementNS(W_NS, 'w:tcPr');
              fbCells[0].insertBefore(tcPr, fbCells[0].firstChild);
            }
            const existingMerge = tcPr.getElementsByTagName('w:vMerge')[0];
            if (existingMerge) tcPr.removeChild(existingMerge);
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

      // Paragraphe vide d'espacement entre deux tableaux
      parentNode.insertBefore(xmlDoc.createElementNS(W_NS, 'w:p'), insertAnchor);
    });

    // 3. Suppression du tableau modèle d'origine
    if (hasQuestionTitle) parentNode.removeChild(templateTitleP);
    parentNode.removeChild(templateTable);

    // 4. Ré-empaquetage et téléchargement du .docx
    const serializedXml = new XMLSerializer().serializeToString(xmlDoc);
    zip.file('word/document.xml', serializedXml);

    const blob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });

    const safeFileName = (documentTitle || 'Relecture_Moodle')
      .replace(/[^a-zA-Z0-9À-ÿ _-]/g, '_')
      .trim();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFileName}_.docx`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error(err);
    setError(`Erreur lors de l'export Word : ${err.message}`);
  }
};

const handleExportPdf = () => {
  if (visibleItems.length === 0) return;

  const stripHtml = (s) => (s ? s.replace(/<[^>]+>/g, '').trim() : '');
  const content = [];
  let num = 0;

  // En-tête du document
  content.push({
    columns: [
      {
        width: '*',
        stack: [
          { text: 'DOCUMENT DE RELECTURE – TEST MOODLE', fontSize: 8, bold: true, color: '#2563eb', characterSpacing: 1 },
          { text: documentTitle || 'Export Moodle', fontSize: 16, bold: true, color: '#1e293b', margin: [0, 3, 0, 0] },
        ],
      },
      {
        width: 'auto',
        alignment: 'right',
        stack: [
          {
            text: `${questionCount} question${questionCount > 1 ? 's' : ''}${
              descCount > 0 ? ` · ${descCount} consigne${descCount > 1 ? 's' : ''}` : ''
            }`,
            fontSize: 9,
            bold: true,
            color: '#334155',
          },
          { text: `Édité le ${new Date().toLocaleDateString('fr-FR')}`, fontSize: 8, color: '#64748b', margin: [0, 2, 0, 0] },
        ],
      },
    ],
    margin: [0, 0, 0, 8],
  });

  content.push({
    canvas: [{ type: 'line', x1: 0, y1: 0, x2: 515, y2: 0, lineWidth: 1.5, lineColor: '#cbd5e1' }],
    margin: [0, 0, 0, 14],
  });

  // Parcours des éléments
  visibleItems.forEach((item) => {
    // 1. CATÉGORIE
    if (item.type === 'category') {
      const catStack = [{ text: item.title, bold: true, fontSize: 11, color: '#ffffff' }];
      if (showCategoryPath && item.fullPath) {
        catStack.push({ text: item.fullPath, fontSize: 8, color: '#cbd5e1', margin: [0, 3, 0, 0] });
      }
      if (item.data?.text) {
        catStack.push(...htmlToPdfMake(item.data.text, { fontSize: 9, color: '#e2e8f0' }));
      }
      content.push({
        table: { widths: ['*'], body: [[{ stack: catStack, fillColor: '#1e293b', margin: [10, 10, 10, 6] }]] },
        layout: 'noBorders',
        margin: [0, 4, 0, 10],
      });
      return;
    }

    // 2. DESCRIPTION
    if (item.type === 'description') {
      content.push({
        unbreakable: true,
        table: {
          widths: ['*'],
          body: [[{
            fillColor: '#eff6ff',
            margin: [10, 8, 10, 8],
            stack: [
              {
                columns: [
                  { text: 'DESCRIPTION', fontSize: 8, bold: true, color: '#1d4ed8', characterSpacing: 1 },
                  { text: item.title, fontSize: 8, bold: true, color: '#3b82f6', alignment: 'right' },
                ],
                margin: [0, 0, 0, 6],
              },
              ...htmlToPdfMake(item.data.text, { fontSize: 10, color: '#334155' }),
            ],
          }]],
        },
        layout: {
          hLineWidth: () => 1,
          vLineWidth: () => 1,
          hLineColor: () => '#bfdbfe',
          vLineColor: () => '#bfdbfe',
        },
        margin: [0, 0, 0, 10],
      });
      return;
    }

    // 3. QUESTION
    num += 1;
    const { qText, qType, qPoint, shuffleAnswers, fGeneral, fCorrect, fPartial, fIncorrect, props } = item.data;

    const showCorrect = fCorrect && stripHtml(fCorrect) !== 'Votre réponse est correcte.';
    const showPartial = fPartial && stripHtml(fPartial) !== 'Votre réponse est partiellement correcte.' && qType !== 'TF';
    const showIncorrect = fIncorrect && stripHtml(fIncorrect) !== 'Votre réponse est incorrecte.';
    const hasFb = fGeneral || showCorrect || showPartial || showIncorrect;

    const badgesText = [
      shuffleAnswers ? '[Mélangé]' : null,
      `[${qType === 'TF' ? 'VRAI/FAUX' : qType}]`,
      `[${qPoint} Point${Number(qPoint) > 1 ? 's' : ''}]`,
    ].filter(Boolean).join('  ');

    const cardStack = [
      // En-tête de la question
      {
        columns: [
          {
            width: 'auto',
            table: {
              widths: ['auto'],
              body: [[
                {
                  text: `Question ${num}`,
                  bold: true,
                  fontSize: 8,
                  color: '#ffffff',
                  fillColor: '#1e293b',
                },
              ]],
            },
            layout: {
              hLineWidth: () => 0,
              vLineWidth: () => 0,
              paddingLeft: () => 6,   // ← respiration gauche
              paddingRight: () => 6,  // ← respiration droite
              paddingTop: () => 3,  // ← respiration haute
              paddingBottom: () => 1, // ← respiration basse
            },
          },
          {
            width: '*',
            text: item.title,
            bold: true,
            fontSize: 9,
            color: '#475569',
            margin: [6, 3, 0, 0], // ← espace après le badge + alignement vertical
          },
          {
            width: 'auto',
            text: badgesText,
            fontSize: 8,
            bold: true,
            color: '#1d4ed8',
            alignment: 'right',
            margin: [0, 2.5, 0, 0],
          },
        ],
        margin: [0, 0, 0, 4],
      },
      // Énoncé
      ...htmlToPdfMake(qText, { fontSize: 10, color: '#0f172a', bold: false }),
    ];

    // Propositions
    if (props.length > 0) {
      const answersStack = props.map((p) => {
        const frac = Number(p.fraction);
        const fillColor = frac > 0 ? '#ecfdf5' : frac < 0 ? '#fef2f2' : '#f8fafc';
        const borderColor = frac > 0 ? '#a7f3d0' : frac < 0 ? '#fecaca' : '#e2e8f0';
        const fracColor = frac > 0 ? '#047857' : frac < 0 ? '#b91c1c' : '#475569';

        const ansStack = [...htmlToPdfMake(p.text, { fontSize: 9.5, color: '#334155' })];
        if (p.feedback) {
          ansStack.push(...htmlToPdfMake(p.feedback, { fontSize: 8.5, italics: true, color: '#64748b' }));
        }

        return {
          table: {
            widths: [16, '*', 38],
            body: [[
              { ...drawMarker(qType === 'QCM', frac > 0), fillColor, margin: [2, 1, 0, 0] },
              { stack: ansStack, fillColor, margin: [0, 1, 0, 0] },
              {
                text: `${frac > 0 ? `+${p.fraction}` : p.fraction}%`,
                fontSize: 8,
                bold: true,
                color: fracColor,
                alignment: 'right',
                fillColor,
                margin: [0, 2, 2, 0],
              },
            ]],
          },
          layout: {
            hLineWidth: () => 0.75,
            vLineWidth: () => 0.75,
            hLineColor: () => borderColor,
            vLineColor: () => borderColor,
            paddingTop: () => 6,
            paddingBottom: () => 4,
            paddingLeft: () => 5,
            paddingRight: () => 5,
          },
          margin: [0, 0, 0, 4],
        };
      });

      cardStack.push({ stack: answersStack, margin: [0, 6, 0, 4] });
    }

    // Feedbacks
    if (hasFb) {
      const fbRows = [];
      if (fGeneral) fbRows.push([{ text: 'Général', bold: true, fontSize: 8.5, color: '#64748b' }, { stack: htmlToPdfMake(fGeneral, { fontSize: 8.5, color: '#334155' }) }]);
      if (showCorrect) fbRows.push([{ text: 'Pour réponse correcte :', bold: true, fontSize: 8.5, color: '#059669' }, { stack: htmlToPdfMake(fCorrect, { fontSize: 8.5, color: '#065f46' }) }]);
      if (showPartial) fbRows.push([{ text: 'Pour réponse partiellement correcte :', bold: true, fontSize: 8.5, color: '#d97706' }, { stack: htmlToPdfMake(fPartial, { fontSize: 8.5, color: '#92400e' }) }]);
      if (showIncorrect) fbRows.push([{ text: 'Pour réponse incorrecte :', bold: true, fontSize: 8.5, color: '#dc2626' }, { stack: htmlToPdfMake(fIncorrect, { fontSize: 8.5, color: '#991b1b' }) }]);

      cardStack.push({
        table: {
          widths: ['*'],
          body: [[{
            fillColor: '#f8fafc',
            margin: [8, 6, 8, 6],
            stack: [
              { text: 'FEEDBACKS', fontSize: 7.5, bold: true, color: '#94a3b8', characterSpacing: 1, margin: [0, 0, 0, 4] },
              {
                table: { widths: [90, '*'], body: fbRows },
                layout: 'noBorders',
              },
            ],
          }]],
        },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => '#e2e8f0',
          vLineColor: () => '#e2e8f0',
        },
        margin: [0, 2, 0, 4],
      });
    }

    // Zone de commentaires optionnelle
    if (showReviewBox) {
      cardStack.push({
        text: 'COMMENTAIRES / DEMANDES DE MODIFICATIONS :',
        fontSize: 7.5,
        bold: true,
        color: '#94a3b8',
        margin: [0, 8, 0, 3],
      });
      cardStack.push({
        table: { widths: ['*'], body: [[{ text: ' ', margin: [0, 14, 0, 14] }]] },
        layout: {
          hLineWidth: () => 0.5,
          vLineWidth: () => 0.5,
          hLineColor: () => '#cbd5e1',
          vLineColor: () => '#cbd5e1',
        },
      });
    }

    content.push({
      unbreakable: true,
      table: { widths: ['*'], body: [[{ stack: cardStack, margin: [10, 9, 10, 9] }]] },
      layout: {
        hLineWidth: () => 1,
        vLineWidth: () => 1,
        hLineColor: () => '#cbd5e1',
        vLineColor: () => '#cbd5e1',
      },
      margin: [0, 0, 0, 10],
    });
  });

  const safeFileName = (documentTitle || 'Relecture_Moodle')
    .replace(/[^a-zA-Z0-9À-ÿ _-]/g, '_')
    .trim();

  const docDefinition = {
    pageSize: 'A4',
    pageMargins: [40, 36, 40, 40],
    defaultStyle: { font: 'Roboto', fontSize: 10, lineHeight: 1.3 },
    footer: (currentPage, pageCount) => ({
      text: `${documentTitle || 'Relecture Moodle'}  —  Page ${currentPage} / ${pageCount}`,
      alignment: 'right',
      fontSize: 8,
      color: '#94a3b8',
      margin: [40, 10, 40, 0],
    }),
    content,
  };

  pdfMake.createPdf(docDefinition).download(`${safeFileName}.pdf`);
};

  const naturalCompare = (a, b) =>
    (a || '').localeCompare(b || '', 'fr', { numeric: true, sensitivity: 'base' });

  const visibleItems = (() => {
    // 1. Filtrage des catégories parentes vides (ex: $course$/top/...)
    const filtered = items.filter((item, idx) => {
      if (!hideParentCategories || item.type !== 'category') return true;
      const next = items[idx + 1];
      return !(next && next.type === 'category');
    });

    // Mode 1 : Tri à plat par nom / ID de question (ex: _DES01, _Q001, _Q002, ..., _Q010)
    if (sortMode === 'name') {
      return filtered
        .filter((item) => item.type !== 'category')
        .sort((a, b) => naturalCompare(a.title, b.title));
    }

    // Mode 2 : Regroupement par sous-banques (avec tri naturel des questions à l'intérieur de chaque sous-banque)
    const groups = [];
    let currentGroup = { category: null, items: [] };

    filtered.forEach((item) => {
      if (item.type === 'category') {
        if (currentGroup.category || currentGroup.items.length > 0) {
          groups.push(currentGroup);
        }
        currentGroup = { category: item, items: [] };
      } else {
        currentGroup.items.push(item);
      }
    });
    if (currentGroup.category || currentGroup.items.length > 0) {
      groups.push(currentGroup);
    }

    return groups.flatMap((group) => {
      const sortedChildren = [...group.items].sort((a, b) => naturalCompare(a.title, b.title));
      return group.category ? [group.category, ...sortedChildren] : sortedChildren;
    });
  })();

  const questionCount = items.filter((i) => i.type === 'question').length;
  const descCount = items.filter((i) => i.type === 'description').length;

  let qCounter = 0;

  return (
    <div>
      <style>{`
        ul.Pucecned18 {
          list-style-type: disc;
          padding-left: 1.5rem;
          margin-top: 0.4rem;
          margin-bottom: 0.4rem;
        }
        ul.Pucecned18 li { margin-bottom: 0.2rem; }
        .moodle-html p { margin-bottom: 0.35rem; }
        .moodle-html p:last-child { margin-bottom: 0; }
        .moodle-html img { max-width: 100%; height: auto; border-radius: 0.5rem; margin: 0.5rem 0; }
        .moodle-html ul,
        ul.Pucecned18 {
          list-style-type: disc;
          padding-left: 1.5rem;
          margin-top: 0.4rem;
          margin-bottom: 0.4rem;
        }
        .moodle-html ol {
          list-style-type: decimal;
          padding-left: 1.5rem;
          margin-top: 0.4rem;
          margin-bottom: 0.4rem;
        }
        .moodle-html li {
          margin-bottom: 0.2rem;
        }
          .moodle-html [style*="font-size"] {
          font-size: inherit !important;
          line-height: inherit !important;
        }
        .FondCouleur1 {
          background-color: #dbeafe;
          border-left: 4px solid #2563eb;
          border-radius: 0.5rem;
        }
      `}</style>

      <div className="w-full max-w-7xl mx-auto bg-white rounded-[2rem] shadow-[0_30px_100px_rgba(0,0,0,0.08)] overflow-hidden flex flex-col lg:flex-row border border-slate-100">
        
        {/* COLONNE GAUCHE : IMPORT & OPTIONS (MASQUÉE DANS LE PDF) */}
        <div className="lg:w-[35%] p-8 flex flex-col border-r border-slate-100 bg-white print:hidden">
          <header className="mb-8 flex items-center gap-4">
            <div className="p-3 bg-emerald-600 rounded-xl shadow-lg shadow-blue-200">
              <FileCode className="text-white" size={24} />
            </div>
            <div>
              <h1 className="text-xl font-black tracking-tight text-slate-800">Relecture XML Moodle</h1>
              <p className="text-emerald-600 text-xs font-bold tracking-[0.2em] uppercase mt-1">Moodle XML → PDF/Docx</p>
            </div>
          </header>

          {/* Zone d'import */}
          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept=".xml"
            onClick={(e) => { e.target.value = null; }}
            onChange={(e) => handleFile(e.target.files[0])}
          />
          <div
            onClick={() => fileInputRef.current.click()}
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={(e) => { e.preventDefault(); setIsDragging(false); }}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              handleFile(e.dataTransfer.files[0]);
            }}
            className={`w-full p-6 border-2 border-dashed rounded-[1.5rem] flex flex-col items-center justify-center cursor-pointer transition-all
              ${isDragging ? 'border-blue-500 bg-blue-50 scale-[1.01]' : ''}
              ${!isDragging && items.length > 0 ? 'border-emerald-400 bg-emerald-50' : ''}
              ${!isDragging && items.length === 0 ? 'border-slate-200 bg-slate-50 hover:border-blue-300' : ''}
            `}
          >
            <div className={`w-12 h-12 rounded-2xl border flex items-center justify-center mb-3
              ${items.length > 0 ? 'bg-emerald-500 border-emerald-600 text-white' : 'bg-white border-slate-100 text-blue-600'}
            `}>
              {items.length > 0 ? <Check size={24} /> : <UploadCloud size={24} />}
            </div>
            <p className="font-bold text-sm text-center text-slate-700">
              {fileName || 'Cliquez ou glissez-déposez un export .xml  à partir de la banque de question Moodle'}
            </p>
          </div>

          {error && (
            <div className="mt-4 p-4 bg-red-50 text-red-600 rounded-xl border border-red-100 text-xs font-bold flex gap-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Paramètres du PDF */}
          {items.length > 0 && (
            <div className="mt-6 space-y-5">
              <div>
                <label className="text-xs font-black text-slate-500 uppercase tracking-widest block mb-2">
                  Titre en en-tête du document (PDF & Word)
                </label>
                <input
                  type="text"
                  value={documentTitle}
                  onChange={(e) => setDocumentTitle(e.target.value)}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-700 focus:outline-none focus:border-blue-400"
                />
              </div>

              <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-100">
                <p className="text-xs font-black text-slate-500 uppercase tracking-widest">Options d'affichage</p>
                <div className="pb-2 border-b border-slate-200/70">
                  <span className="text-[11px] font-bold text-slate-500 block mb-1.5">
                    Ordre des questions
                  </span>
                  <div className="grid grid-cols-2 gap-1.5 bg-slate-200/60 p-1 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setSortMode('name')}
                      className={`py-1.5 px-2 rounded-md text-xs font-bold transition-all ${
                        sortMode === 'name'
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      Tri par nom / ID
                    </button>
                    <button
                      type="button"
                      onClick={() => setSortMode('category')}
                      className={`py-1.5 px-2 rounded-md text-xs font-bold transition-all ${
                        sortMode === 'category'
                          ? 'bg-white text-blue-700 shadow-sm'
                          : 'text-slate-600 hover:text-slate-800'
                      }`}
                    >
                      Tri par sous-banques
                    </button>

                  </div>
                </div>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={hideParentCategories}
                    onChange={(e) => setHideParentCategories(e.target.checked)}
                    className="accent-blue-600 w-4 h-4"
                  />
                  Masquer les catégories parentes vides
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={showCategoryPath}
                    onChange={(e) => setShowCategoryPath(e.target.checked)}
                    className="accent-blue-600 w-4 h-4"
                  />
                  Afficher le chemin complet des catégories
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={showReviewBox}
                    onChange={(e) => setShowReviewBox(e.target.checked)}
                    className="accent-blue-600 w-4 h-4"
                  />
                  Ajouter une zone de commentaires par question (pdf)
                </label>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  onClick={handleExportPdf}
                  className="flex-1 py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-black rounded-xl shadow-lg shadow-blue-200 transition-all flex items-center justify-center gap-2 text-xs uppercase tracking-widest"
                >
                  <Download size={16} /> Exporter en PDF
                </button>
                <button
                  onClick={resetAll}
                  title="Réinitialiser"
                  className="px-4 py-3.5 bg-slate-100 hover:bg-red-50 text-slate-500 hover:text-red-600 rounded-xl transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>

             <div className="flex gap-2 pt-2">
              <button
              onClick={handleExportDocx}
              className="w-full py-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 font-bold rounded-xl transition-all flex items-center justify-center gap-2 text-xs uppercase tracking-widest"
            >
              <FileText size={15} className="text-blue-600" />
              Exporter Word – Gabarit
              <span className="px-1.5 py-0.5 text-[9px] font-black bg-amber-100 text-amber-700 rounded">BÊTA</span>
            </button>
              </div>
              
            </div>
          )}
        </div>

        {/* COLONNE DROITE : APERÇU & ZONE IMPRIMABLE */}
          <div className="lg:w-[65%] p-8 bg-[#f8fafc] flex flex-col overflow-y-auto max-h-[90vh] print:block print:w-full print:p-0 print:bg-white print:max-h-none print:overflow-visible">
            {items.length > 0 ? (
            <div>
              {/* En-tête du document (visible à l'écran et dans le PDF) */}
              <div className="mb-6 pb-4 border-b-2 border-slate-200 flex items-end justify-between gap-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600">
                    Document de relecture – Test Moodle
                  </span>
                  <h2 className="text-xl font-black text-slate-800 mt-1">{documentTitle}</h2>
                </div>
                <div className="text-right text-xs text-slate-500 shrink-0">
                  <p className="font-bold text-slate-700">
                    {questionCount} question{questionCount > 1 ? 's' : ''}
                    {descCount > 0 ? ` · ${descCount} consigne${descCount > 1 ? 's' : ''}` : ''}
                  </p>
                  <p>Édité le {new Date().toLocaleDateString('fr-FR')}</p>
                </div>
              </div>

              {/* Liste des blocs rendus */}
              <div className="space-y-4">
                {visibleItems.map((item) => {
                  const num = item.type === 'question' ? ++qCounter : null;
                  return (
                    <PreviewItem
                      key={item.id}
                      item={item}
                      indexNumber={num}
                      showCategoryPath={showCategoryPath}
                      showReviewBox={showReviewBox}
                    />
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="h-full min-h-[400px] flex flex-col items-center justify-center text-center space-y-4 opacity-40 print:hidden">
              <div className="w-24 h-24 bg-slate-200 rounded-3xl flex items-center justify-center border-4 border-white shadow-inner">
                <FileText size={48} className="text-slate-500" />
              </div>
              <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-500 max-w-[260px]">
                Importez un export .xml Moodle pour générer l'aperçu PDF
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}