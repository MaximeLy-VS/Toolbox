import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import JSZip from 'jszip';
import {
  UploadCloud,
  Image as IconImage,
  Download,
  FileArchive,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Filter,
  Loader2,
  SlidersHorizontal,
  Sparkles,
  FileText,
  ShieldCheck,
  Maximize2,
  FolderOpen,
  ImageUpscale,
} from 'lucide-react';

// Presets établissement (dimensions de référence Paysage : grandCote x petitCote)
const RESIZE_PRESETS = [
  { id: 'none', label: 'Pas de resize (original uniquement)', longSide: null, shortSide: null },
  { id: 'intro', label: 'Introduction (350 × 250 px)', longSide: 350, shortSide: 250 },
  { id: 'intro_H', label: 'Intro hauteur prio (H. 350 px)', fixedHeight: 350 },
  { id: 'legende', label: 'Légende | Exploration (700 × 525 px)', longSide: 700, shortSide: 525 },
  { id: 'legende_xl', label: 'Légende | Exploration XL (950 px large)', fixedWidth: 950 },
  { id: 'cartes', label: 'Cartes retournables (350 × 230 px)', longSide: 350, shortSide: 230 },
  { id: 'tcm', label: 'TCM | Relier (120 × 90 px)', longSide: 120, shortSide: 90 },
  { id: 'accordeon', label: 'Accordéon (300 × 225 px)', longSide: 300, shortSide: 225 },
  { id: 'carrousel', label: 'Carrousel | Conclusion (400 × 300 px)', longSide: 400, shortSide: 300 }
];

// Calcule les dimensions cibles en respectant la proportion d'origine et l'orientation Portrait/Paysage
const computeTargetDimensions = (origW, origH, presetId) => {
  if (!presetId || presetId === 'none' || !origW || !origH) return null;
  const preset = RESIZE_PRESETS.find((p) => p.id === presetId);
  if (!preset) return null;

  const ratio = origW / origH;
  const isPortrait = origH > origW;

  // Cas particulier : Légende XL impose 950 px de large
  if (preset.fixedWidth) {
    const targetW = preset.fixedWidth;
    const targetH = Math.max(1, Math.round(targetW / ratio));
    return { width: targetW, height: targetH, orientation: isPortrait ? 'Portrait' : 'Paysage' };
  }

    // Cas particulier : Priorité à la hauteur pour les presets "fixedHeight"
  if (preset.fixedHeight) {
    const targetH = preset.fixedHeight;
    const targetW = Math.max(1, Math.round(targetH * ratio));
    return { width: targetW, height: targetH, orientation: isPortrait ? 'Portrait' : 'Paysage' };
  }


  // Déclinaison Portrait / Paysage : le bord long du preset pilote le bord long de l'image
  if (isPortrait) {
    const targetH = preset.longSide;
    const targetW = Math.max(1, Math.round(targetH * ratio));
    return { width: targetW, height: targetH, orientation: 'Portrait' };
  } else {
    const targetW = preset.longSide;
    const targetH = Math.max(1, Math.round(targetW / ratio));
    return { width: targetW, height: targetH, orientation: 'Paysage' };
  }
};

// Redimensionne un Blob image via Canvas haute qualité
const resizeImageBlob = (url, targetWidth, targetHeight, extension) => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

      const extLower = extension.toLowerCase();
      let mimeType = 'image/png';
      let quality = undefined;

      if (extLower === 'jpg' || extLower === 'jpeg') {
        mimeType = 'image/jpeg';
        quality = 0.92;
      } else if (extLower === 'webp') {
        mimeType = 'image/webp';
        quality = 0.92;
      }

      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Échec de la génération du Blob redimensionné.'));
        },
        mimeType,
        quality
      );
    };
    img.onerror = () => reject(new Error("Impossible de charger l'image pour le redimensionnement."));
    img.src = url;
  });
};

// Construit le nom de fichier redimensionné (ex: Manuscrit_Fig01_350x233.png)
const buildResizedFileName = (baseFileName, targetDims, fallbackExt) => {
  const extMatch = baseFileName.match(/(\.[^.]+)$/);
  const extPart = extMatch ? extMatch[1] : `.${fallbackExt.toLowerCase()}`;
  const basePart = baseFileName.replace(/\.[^.]+$/, '');
  return `${basePart}_${targetDims.width}x${targetDims.height}${extPart}`;
};

// Calcule une empreinte SHA-256 unique pour repérer les logos copiés-collés plusieurs fois
const computeBlobHash = async (blob) => {
  const buffer = await blob.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};

// Lit l'ordre exact d'apparition des médias dans un document Word (.docx)
const parseDocxAppearanceOrder = async (zip) => {
  const orderedTargets = [];
  const seen = new Set();

  try {
    const parser = new DOMParser();
    const relsText = await zip.file('word/_rels/document.xml.rels')?.async('string');
    const docText = await zip.file('word/document.xml')?.async('string');
    if (!relsText || !docText) return [];

    const relsXml = parser.parseFromString(relsText, 'text/xml');
    const relMap = {};
    relsXml.querySelectorAll('Relationship').forEach((rel) => {
      const target = rel.getAttribute('Target') || '';
      if (target.includes('media/')) {
        relMap[rel.getAttribute('Id')] = target.split('/').pop();
      }
    });

    const docXml = parser.parseFromString(docText, 'text/xml');
    const allElements = docXml.getElementsByTagName('*');
    for (let el of allElements) {
      const rId = el.getAttribute('r:embed') || el.getAttribute('r:id');
      if (rId && relMap[rId] && !seen.has(relMap[rId])) {
        seen.add(relMap[rId]);
        orderedTargets.push(relMap[rId]);
      }
    }
  } catch (e) {
    console.warn("Impossible de résoudre l'ordre XML Word, repli sur l'ordre de l'archive.", e);
  }

  return orderedTargets;
};

// Extrait et filtre les médias d'un PowerPoint (.pptx) en écartant le gabarit
const extractFilteredPptxMedia = async (zip, ignoreTemplate = true) => {
  const parser = new DOMParser();

  // 1. Identifier les médias liés aux Masques (slideMasters) et Dispositions (slideLayouts)
  const templateMediaSet = new Set();
  const masterAndLayoutRels = Object.keys(zip.files).filter((path) =>
    /^ppt\/(slideMasters|slideLayouts)\/_rels\/.+\.rels$/.test(path)
  );

  for (const relPath of masterAndLayoutRels) {
    const xmlText = await zip.file(relPath)?.async('string');
    if (!xmlText) continue;
    const xml = parser.parseFromString(xmlText, 'text/xml');
    xml.querySelectorAll('Relationship').forEach((rel) => {
      const target = rel.getAttribute('Target') || '';
      if (target.includes('media/')) {
        templateMediaSet.add(target.split('/').pop());
      }
    });
  }

  // 2. Parcourir les diapositives dans l'ordre numérique (slide1, slide2, ..., slide10)
  const slideFiles = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => {
      const numA = parseInt(a.match(/slide(\d+)\.xml/)[1], 10);
      const numB = parseInt(b.match(/slide(\d+)\.xml/)[1], 10);
      return numA - numB;
    });

  const usageCount = {};
  const orderedAppearances = [];

  for (const slidePath of slideFiles) {
    const slideNum = slidePath.match(/slide(\d+)\.xml/)[1];
    const relsPath = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    const relsText = await zip.file(relsPath)?.async('string');
    const slideText = await zip.file(slidePath)?.async('string');
    if (!relsText || !slideText) continue;

    const relsXml = parser.parseFromString(relsText, 'text/xml');
    const relMap = {};
    relsXml.querySelectorAll('Relationship').forEach((rel) => {
      const target = rel.getAttribute('Target') || '';
      if (target.includes('media/')) {
        relMap[rel.getAttribute('Id')] = target.split('/').pop();
      }
    });

    const slideXml = parser.parseFromString(slideText, 'text/xml');
    const pics = slideXml.getElementsByTagName('p:pic');
    const seenOnThisSlide = new Set();

    for (let pic of pics) {
      const cNvPr = pic.getElementsByTagName('p:cNvPr')[0];
      const shapeName = cNvPr?.getAttribute('name') || '';
      const blip = pic.getElementsByTagName('a:blip')[0];
      const rId = blip?.getAttribute('r:embed');
      const mediaFile = rId ? relMap[rId] : null;

      if (!mediaFile) continue;

      if (ignoreTemplate && templateMediaSet.has(mediaFile)) continue;

      if (ignoreTemplate && /^(logo|picto|ic[oô]ne|bandeau|header|footer|gabarit)/i.test(shapeName)) {
        continue;
      }

      if (!seenOnThisSlide.has(mediaFile)) {
        seenOnThisSlide.add(mediaFile);
        usageCount[mediaFile] = (usageCount[mediaFile] || 0) + 1;
        orderedAppearances.push({ mediaFile, slideNum: Number(slideNum), shapeName });
      }
    }
  }

  // 3. Filtrer les pictogrammes récurrents (>= 3 slides) et les doublons binaires (SHA-256)
  const seenHashes = new Set();
  const finalMediaList = [];

  for (const item of orderedAppearances) {
    if (ignoreTemplate && slideFiles.length > 3 && usageCount[item.mediaFile] >= 3) {
      continue;
    }

    const entry = zip.file(`ppt/media/${item.mediaFile}`);
    if (!entry) continue;

    const blob = await entry.async('blob');
    const hash = await computeBlobHash(blob);

    if (ignoreTemplate && seenHashes.has(hash)) {
      continue;
    }
    seenHashes.add(hash);

    finalMediaList.push({
      originalName: item.mediaFile,
      slideNum: item.slideNum,
      blob
    });
  }

  return finalMediaList;
};

// Récupère les dimensions naturelles d'un Blob image
const getImageDimensions = (url, extension) => {
  return new Promise((resolve) => {
    if (['emf', 'wmf'].includes(extension.toLowerCase())) {
      resolve({ width: 0, height: 0, isVectorLegacy: true });
      return;
    }
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight, isVectorLegacy: false });
    img.onerror = () => resolve({ width: 0, height: 0, isVectorLegacy: false });
    img.src = url;
  });
};

// Retourne le handle du dossier courant s'il s'appelle déjà "resize" ou "resized", sinon crée/ouvre "Resized"
const getOrCreateResizedDirHandle = async (parentDirHandle) => {
  const folderName = (parentDirHandle?.name || '').trim();
  if (/^resized?$/i.test(folderName)) {
    return parentDirHandle;
  }
  return await parentDirHandle.getDirectoryHandle('Resized', { create: true });
};

export default function MediaExtractorApp() {
  const [fileName, setFileName] = useState('');
  const [loadedArchive, setLoadedArchive] = useState(null); // { zip, name, isDocx }
  const [directoryHandle, setDirectoryHandle] = useState(null); // Handle natif File System Access
  const [images, setImages] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);
  const [downloadingSingleId, setDownloadingSingleId] = useState(null);
  const [error, setError] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  // Filtres et options
  const [minDimension, setMinDimension] = useState(150);
  const [qualityFilter, setQualityFilter] = useState('all'); // 'all' | 'hd' | 'warning' | 'low'
  const [renameMode, setRenameMode] = useState('order'); // 'order' | 'original'
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [ignoreTemplate, setIgnoreTemplate] = useState(true);
  const [resizeSelections, setResizeSelections] = useState({}); // { [imgId]: presetId }

  const fileInputRef = useRef(null);
  const [exportSuccessMsg, setExportSuccessMsg] = useState('');

  const [inputMode, setInputMode] = useState('folder'); // 'office' | 'folder'
  const folderInputRef = useRef(null);

  const getQualityBadge = (width, height) => {
    const maxDim = Math.max(width, height);
    if (maxDim >= 1500) {
      return {
        level: 'hd',
        label: 'Haute Déf.',
        detail: 'Imprimable (≥ 1500px)',
        badgeClass: 'bg-emerald-50 text-emerald-600 border-emerald-200',
        dotClass: 'bg-emerald-500',
        icon: CheckCircle2
      };
    }
    if (maxDim >= 600) {
      return {
        level: 'warning',
        label: 'Moyenne',
        detail: 'Web / Petit format',
        badgeClass: 'bg-amber-50 text-amber-600 border-amber-200',
        dotClass: 'bg-amber-500',
        icon: AlertTriangle
      };
    }
    return {
      level: 'low',
      label: 'Basse Déf.',
      detail: 'Risque pixelisation',
      badgeClass: 'bg-red-50 text-red-600 border-red-200',
      dotClass: 'bg-red-500',
      icon: XCircle
    };
  };

  const extractFromArchive = useCallback(
    async (archiveData, shouldIgnoreTemplate) => {
      if (!archiveData) return;
      const { zip, name, isDocx } = archiveData;

      setIsProcessing(true);
      setError('');

      try {
        let rawEntries = [];

        if (isDocx) {
          const orderedNames = await parseDocxAppearanceOrder(zip);
          for (const [path, entry] of Object.entries(zip.files)) {
            if (!entry.dir && path.startsWith('word/media/')) {
              rawEntries.push({ originalName: path.split('/').pop(), entry });
            }
          }
          rawEntries.sort((a, b) => {
            const idxA = orderedNames.indexOf(a.originalName);
            const idxB = orderedNames.indexOf(b.originalName);
            if (idxA === -1 && idxB === -1) {
              return a.originalName.localeCompare(b.originalName, undefined, { numeric: true });
            }
            if (idxA === -1) return 1;
            if (idxB === -1) return -1;
            return idxA - idxB;
          });
        } else {
          const filteredPptxItems = await extractFilteredPptxMedia(zip, shouldIgnoreTemplate);
          rawEntries = filteredPptxItems.map((item) => ({
            originalName: item.originalName,
            blob: item.blob,
            slideNum: item.slideNum
          }));
        }

        if (rawEntries.length === 0) {
          setImages((prev) => {
            prev.forEach((img) => URL.revokeObjectURL(img.url));
            return [];
          });
          setError(
            !isDocx && shouldIgnoreTemplate
              ? 'Aucune image éditoriale détectée (toutes appartiennent au gabarit). Décochez le filtre gabarit pour tout voir.'
              : "Aucune image trouvée dans l'archive de ce document."
          );
          setIsProcessing(false);
          return;
        }

        const baseDocName = name.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');
        const extracted = [];

        for (let i = 0; i < rawEntries.length; i++) {
          const item = rawEntries[i];
          const fileExt = item.originalName.split('.').pop().toLowerCase();
          const blob = item.blob || (await item.entry.async('blob'));
          const url = URL.createObjectURL(blob);
          const { width, height, isVectorLegacy } = await getImageDimensions(url, fileExt);

          const padIndex = String(i + 1).padStart(2, '0');
          const smartName = `${baseDocName}_Fig${padIndex}.${fileExt}`;

          extracted.push({
            id: `${item.originalName}-${i}`,
            index: i + 1,
            slideNum: item.slideNum || null,
            originalName: item.originalName,
            smartName,
            extension: fileExt.toUpperCase(),
            sizeBytes: blob.size,
            width,
            height,
            isVectorLegacy,
            url,
            blob,
            quality: isVectorLegacy
              ? {
                  level: 'warning',
                  label: 'Vectoriel EMF/WMF',
                  detail: 'À ouvrir sous Illustrator/Inkscape',
                  badgeClass: 'bg-purple-50 text-purple-600 border-purple-200',
                  dotClass: 'bg-purple-500'
                }
              : getQualityBadge(width, height)
          });
        }

        setImages((prev) => {
          prev.forEach((img) => URL.revokeObjectURL(img.url));
          return extracted;
        });

        setResizeSelections({});

        const initialSelection = new Set(
          extracted
            .filter((img) => img.isVectorLegacy || Math.max(img.width, img.height) >= minDimension)
            .map((img) => img.id)
        );
        setSelectedIds(initialSelection);
      } catch (err) {
        console.error(err);
        setError("Erreur lors de la lecture de l'archive. Le fichier est peut-être corrompu ou protégé par mot de passe.");
      } finally {
        setIsProcessing(false);
      }
    },
    [minDimension]
  );

  useEffect(() => {
    if (loadedArchive && loadedArchive.type === 'pptx') {
      extractFromArchive(loadedArchive, ignoreTemplate);
    }
  }, [ignoreTemplate, loadedArchive, extractFromArchive]);

  const processOfficeFile = async (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop().toLowerCase();

    if (!['docx', 'pptx'].includes(ext)) {
      setError(
        'Format non supporté. Veuillez déposer un fichier .docx ou .pptx (les anciens .doc/.ppt binaires doivent être réenregistrés en .docx/.pptx).'
      );
      return;
    }

    setIsProcessing(true);
    setError('');
    setDirectoryHandle(null);

    try {
      const zip = await JSZip.loadAsync(file);
      const isDocx = ext === 'docx';
      const archiveData = { zip, name: file.name, isDocx, type: isDocx ? 'docx' : 'pptx' };

      setFileName(file.name);
      setLoadedArchive(archiveData);
      await extractFromArchive(archiveData, ignoreTemplate);
    } catch (err) {
      console.error(err);
      setError("Impossible d'ouvrir ce fichier ZIP Office.");
      setIsProcessing(false);
    }
  };

  const processImageFolder = async (fileList, explicitFolderName = null) => {
    const validExtensions = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg'];
    const imageFiles = Array.from(fileList || [])
      .filter((f) => {
        const ext = f.name.split('.').pop().toLowerCase();
        return validExtensions.includes(ext) && !f.name.startsWith('.');
      })
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

    if (imageFiles.length === 0) {
      setError('Aucune image valide (PNG, JPG, WEBP, SVG) trouvée dans ce dossier.');
      return;
    }

    setIsProcessing(true);
    setError('');

    try {
      // Récupère le nom du dossier racine via webkitRelativePath si disponible
      const firstRelPath = imageFiles[0].webkitRelativePath || '';
      const folderName =
        explicitFolderName ||
        (firstRelPath.includes('/') ? firstRelPath.split('/')[0] : 'Dossier_images');

      const extracted = [];

      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        const fileExt = file.name.split('.').pop().toLowerCase();
        const url = URL.createObjectURL(file);
        const { width, height } = await getImageDimensions(url, fileExt);

        const padIndex = String(i + 1).padStart(2, '0');
        const cleanBase = folderName.replace(/[^a-zA-Z0-9_-]/g, '_');
        const smartName = `${cleanBase}_Fig${padIndex}.${fileExt}`;

        extracted.push({
          id: `${file.name}-${i}`,
          index: i + 1,
          slideNum: null,
          originalName: file.name,
          smartName,
          extension: fileExt.toUpperCase(),
          sizeBytes: file.size,
          width,
          height,
          isVectorLegacy: false,
          url,
          blob: file,
          quality: getQualityBadge(width, height)
        });
      }

      setImages((prev) => {
        prev.forEach((img) => URL.revokeObjectURL(img.url));
        return extracted;
      });

      setFileName(folderName);
      setLoadedArchive({ zip: null, name: folderName, isDocx: false, type: 'folder' });
      setResizeSelections({});
      setSelectedIds(new Set(extracted.map((img) => img.id)));
    } catch (err) {
      console.error(err);
      setError('Erreur lors de la lecture du dossier d’images.');
    } finally {
      setIsProcessing(false);
    }
  };

  const filteredImages = useMemo(() => {
    return images.filter((img) => {
      const maxDim = Math.max(img.width, img.height);
      if (!img.isVectorLegacy && maxDim < minDimension) return false;
      if (qualityFilter !== 'all' && img.quality.level !== qualityFilter) return false;
      return true;
    });
  }, [images, minDimension, qualityFilter]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllFiltered = () => {
    const allFilteredSelected = filteredImages.every((img) => selectedIds.has(img.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allFilteredSelected) {
        filteredImages.forEach((img) => next.delete(img.id));
      } else {
        filteredImages.forEach((img) => next.add(img.id));
      }
      return next;
    });
  };

  const handlePresetChange = (imgId, presetId) => {
    setResizeSelections((prev) => ({
      ...prev,
      [imgId]: presetId
    }));
    if (presetId !== 'none') {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.add(imgId);
        return next;
      });
    }
  };

  // Gestion du choix de dossier via File System Access API ou input classique
  const handleSelectFolder = async () => {
  // 1. Navigateurs Chromium (Chrome, Edge) : accès direct en lecture/écriture
  if ('showDirectoryPicker' in window) {
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      const files = [];
      for await (const entry of dirHandle.values()) {
        if (entry.kind === 'file') {
          const file = await entry.getFile();
          files.push(file);
        }
      }
      setDirectoryHandle(dirHandle);
      await processImageFolder(files, dirHandle.name);
      return;
    } catch (err) {
      if (err.name === 'AbortError') return; // L'utilisateur a fermé la fenêtre
      console.warn('Repli sur input classique :', err);
    }
  }

  // 2. Repli Firefox / Safari (lecture seule via input)
  setDirectoryHandle(null);
  folderInputRef.current?.click();
};

  // Téléchargement unitaire de l'image au format redimensionné sélectionné
  const handleDownloadSingleResized = async (e, img, targetDims, displayName) => {
    e.stopPropagation();
    if (!targetDims || downloadingSingleId) return;

   setDownloadingSingleId(img.id);
    try {
      const resizedFileName = buildResizedFileName(displayName, targetDims, img.extension);

      // 1. Si un dossier source est ouvert en écriture, on écrit directement dans Resized/
      if (directoryHandle) {
        const resizedBlob = await resizeImageBlob(
          img.url,
          targetDims.width,
          targetDims.height,
          img.extension
        );
        const resizedDir = await getOrCreateResizedDirHandle(directoryHandle);
        const fileHandle = await resizedDir.getFileHandle(resizedFileName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(resizedBlob);
        await writable.close();

        const isAlreadyResizedDir = /^resized?$/i.test((directoryHandle.name || '').trim());
        const pathLabel = isAlreadyResizedDir
          ? `${directoryHandle.name}/${resizedFileName}`
          : `${directoryHandle.name}/Resized/${resizedFileName}`;

        setExportSuccessMsg(`Enregistré dans ${pathLabel}`);
        setTimeout(() => setExportSuccessMsg(''), 4000);
        return;
      }

      // 2. Boîte de dialogue "Enregistrer sous" (appelée AVANT tout await pour garder l'activation utilisateur)
      if ('showSaveFilePicker' in window) {
        try {
          const saveHandle = await window.showSaveFilePicker({
            suggestedName: resizedFileName
          });
          // On génère le Blob uniquement après que l'utilisateur a validé le chemin
          const resizedBlob = await resizeImageBlob(
            img.url,
            targetDims.width,
            targetDims.height,
            img.extension
          );
          const writable = await saveHandle.createWritable();
          await writable.write(resizedBlob);
          await writable.close();
          return;
        } catch (pickerErr) {
          // Si l'utilisateur a volontairement cliqué sur "Annuler", on arrête proprement sans erreur
          if (pickerErr.name === 'AbortError') return;
          // Sinon (SecurityError, iframe, etc.), on continue vers le repli <a download> ci-dessous
          console.warn('Repli sur téléchargement classique :', pickerErr);
        }
      }

      // 3. Repli navigateur standard (Firefox/Safari ou échec du picker)
      const resizedBlob = await resizeImageBlob(
        img.url,
        targetDims.width,
        targetDims.height,
        img.extension
      );
      const url = URL.createObjectURL(resizedBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = resizedFileName;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error(err);
        setError(`Impossible de redimensionner ${displayName}.`);
      }
    } finally {
      setDownloadingSingleId(null);
    }
  };

  // Génère et télécharge l'archive ZIP avec les originaux + le sous-dossier Resized/
  const handleExport = async () => {
    const toExport = filteredImages.filter((img) => selectedIds.has(img.id));
    if (toExport.length === 0) return;

    const isFolderMode = loadedArchive?.type === 'folder';
    if (isFolderMode && activeResizedCount === 0) return;

    setIsZipping(true);
    setError('');
    setExportSuccessMsg('');

    try {
      const baseDocName = fileName.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_');

      // Détermine le dossier cible sur le disque (déjà ouvert ou via "Enregistrer sous")
      let targetRootHandle = directoryHandle;
      if (!targetRootHandle && 'showDirectoryPicker' in window) {
        try {
          targetRootHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
        } catch (pickerErr) {
          if (pickerErr.name === 'AbortError') return; // Annulation volontaire
          console.warn('showDirectoryPicker indisponible, repli sur le ZIP :', pickerErr);
          targetRootHandle = null; // Force le passage au CAS 2 (ZIP)
        }
      }

      // --- CAS 1 : Écriture directe dans l'explorateur (Chrome / Edge) ---
      if (targetRootHandle) {
        let resizedDirHandle = null;

        for (const img of toExport) {
          const targetName = renameMode === 'order' ? img.smartName : img.originalName;

          // En mode Manuscrit Office, on écrit l'original dans le dossier choisi
          if (!isFolderMode) {
            const origHandle = await targetRootHandle.getFileHandle(targetName, { create: true });
            const writable = await origHandle.createWritable();
            await writable.write(img.blob);
            await writable.close();
          }

          // Écriture de la version redimensionnée (directement si déjà dans resize/resized, sinon dans Resized/)
          const presetId = resizeSelections[img.id];
          if (loadedArchive && !loadedArchive.isDocx && presetId && presetId !== 'none' && !img.isVectorLegacy) {
            const targetDims = computeTargetDimensions(img.width, img.height, presetId);
            if (targetDims) {
              if (!resizedDirHandle) {
                resizedDirHandle = await getOrCreateResizedDirHandle(targetRootHandle);
              }
              const resizedBlob = await resizeImageBlob(img.url, targetDims.width, targetDims.height, img.extension);
              const resizedFileName = buildResizedFileName(targetName, targetDims, img.extension);

              const fileHandle = await resizedDirHandle.getFileHandle(resizedFileName, { create: true });
              const writable = await fileHandle.createWritable();
              await writable.write(resizedBlob);
              await writable.close();
            }
          }
        }

        const isAlreadyResizedDir = /^resized?$/i.test((targetRootHandle.name || '').trim());
        const resizedDisplayPath = isAlreadyResizedDir
          ? `${targetRootHandle.name}/`
          : `${targetRootHandle.name}/Resized/`;

        const msg = isFolderMode
          ? `${activeResizedCount} image(s) enregistrée(s) dans ${resizedDisplayPath}`
          : `${toExport.length} média(s) enregistré(s) dans ${targetRootHandle.name}/${activeResizedCount > 0 && !isAlreadyResizedDir ? ' (et Resized/)' : ''}`;

          setExportSuccessMsg(msg);
        setTimeout(() => setExportSuccessMsg(''), 5000);
        return; // <-- Empêche l'exécution du repli ZIP ci-dessous
      }

      // --- CAS 2 : Repli ZIP classique (Firefox / Safari) ---
      const outZip = new JSZip();
      const rootFolder = outZip.folder(`${baseDocName}_medias`);
      let resizedFolder = null;

      for (const img of toExport) {
        const targetName = renameMode === 'order' ? img.smartName : img.originalName;

        if (!isFolderMode) {
          rootFolder.file(targetName, img.blob);
        }

        const presetId = resizeSelections[img.id];
        if (loadedArchive && !loadedArchive.isDocx && presetId && presetId !== 'none' && !img.isVectorLegacy) {
          const targetDims = computeTargetDimensions(img.width, img.height, presetId);
          if (targetDims) {
            const targetFolder = isFolderMode
              ? rootFolder
              : (resizedFolder || (resizedFolder = rootFolder.folder('Resized')));

            const resizedBlob = await resizeImageBlob(img.url, targetDims.width, targetDims.height, img.extension);
            const resizedFileName = buildResizedFileName(targetName, targetDims, img.extension);
            targetFolder.file(resizedFileName, resizedBlob);
          }
        }
      }

      const content = await outZip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(content);
      link.download = `${baseDocName}_images_HD.zip`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 5000);
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error(err);
        setError("Erreur lors de l'enregistrement des fichiers.");
      }
    } finally {
      setIsZipping(false);
    }
  };

  const formatBytes = (bytes) => {
    if (bytes < 1024) return `${bytes} o`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  };

  const hiddenParasitesCount = images.filter(
    (img) => !img.isVectorLegacy && Math.max(img.width, img.height) < minDimension
  ).length;

  const selectedExportCount = filteredImages.filter((img) => selectedIds.has(img.id)).length;

  const activeResizedCount = useMemo(() => {
    if (!loadedArchive || loadedArchive.isDocx) return 0;
    return filteredImages.filter(
      (img) =>
        selectedIds.has(img.id) &&
        !img.isVectorLegacy &&
        resizeSelections[img.id] &&
        resizeSelections[img.id] !== 'none'
    ).length;
  }, [filteredImages, selectedIds, resizeSelections, loadedArchive]);
  
  const isFolderMode = loadedArchive?.type === 'folder';
  const supportsDirectFS = typeof window !== 'undefined' && 'showDirectoryPicker' in window;
  const canExport = isFolderMode ? activeResizedCount > 0 : selectedExportCount > 0;

  const exportButtonLabel = (() => {
    if (!canExport) {
      return isFolderMode ? 'Choisissez un preset de resize' : 'Aucune image chargée';
    }
    if (directoryHandle) {
      return `Enregistrer dans /resized (${activeResizedCount})`;
    }
    if (supportsDirectFS) {
      return isFolderMode
        ? `Enregistrer sous... (${activeResizedCount} RESIZED)`
        : `Enregistrer sous... (${selectedExportCount} MÉDIA${selectedExportCount > 1 ? 'S' : ''})`;
    }
    return `Télechargez le .zip (${isFolderMode ? activeResizedCount : selectedExportCount})`;
  })();

  return (
    <div>
      <style>{`
        @keyframes fadeSlideUp {
          from { opacity: 0; transform: translateY(15px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fade-slide-up {
          animation: fadeSlideUp 0.5s ease-in-out forwards;
        }
        .animate-fade-slide-up-delayed {
          animation: fadeSlideUp 0.5s ease-in-out 0.15s forwards;
          opacity: 0;
        }
      `}</style>

      <div className="w-full bg-white rounded-[2rem] shadow-2xl shadow-black-100 overflow-hidden flex flex-col md:flex-row border border-slate-100 animate-fade-slide-up">
        
        {/* COLONNE GAUCHE (35%) : Import, Paramètres de filtrage & Export */}
        <div className="md:w-[35%] bg-slate-50/50 p-10 flex flex-col border-b md:border-b-0 md:border-r border-slate-100">
          <header className="mb-8 animate-fade-slide-up">
            <div className="flex items-center gap-4 mb-6">
              <div className="p-3 bg-sky-600 rounded-2xl shadow-xl shadow-indigo-200">
                <ImageUpscale className="text-white" size={24} />
              </div>
              <div>
                <h1 className="text-lg font-black tracking-tight text-slate-800">Resize et extracteur de médias</h1>
                <p className="text-sky-600 text-[10px] font-bold tracking-[0.2em] uppercase">Manuscrits Word & PowerPoint, dossiers images</p>
              </div>
            </div>
            <div className="flex bg-slate-200/50 p-1.5 rounded-2xl mb- animate-fade-slide-up-delayed">
              
              <button
                type="button"
                onClick={() => {
                  setInputMode('folder');
                  setError('');
                  setRenameMode('original')
                }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all duration-300 ${
                  inputMode === 'folder' ? 'bg-white shadow-md text-sky-600' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <FolderOpen size={16} /> Resize en lot
              </button>

              <button
                type="button"
                onClick={() => {
                  setInputMode('office');
                  setError('');
                }}
                className={`flex-1 py-2.5 text-xs font-bold rounded-xl flex items-center justify-center gap-2 transition-all duration-300 ${
                  inputMode === 'office' ? 'bg-white shadow-md text-sky-600' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                <FileArchive size={16} /> Extraction
              </button>
          </div>
          <p className="text-slate-400 py-2.5 text-xs font-medium text-center select-none">
            {fileName ? fileName : inputMode === 'office' ? "Extrayez les images à leur format original depuis un manuscrit .docx ou .pptx (presets de redimensionnement pour les .pptx)" : "Sélectionnez un dossier d'images pour les redimensionner selon vos presets."}
          </p>
          </header>

          {/* Zone de dépôt */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              if (inputMode === 'office') {
                if (e.dataTransfer.files?.[0]) processOfficeFile(e.dataTransfer.files[0]);
              } else {
                setDirectoryHandle(null);
                if (e.dataTransfer.files?.length) processImageFolder(e.dataTransfer.files);
              }
            }}
            onClick={() => (inputMode === 'office' ? fileInputRef.current?.click() : handleSelectFolder())}
            className={`animate-fade-slide-up border-2 border-dashed rounded-[2rem] p-7 text-center cursor-pointer transition-all duration-300 ease-in-out flex flex-col items-center justify-center group mb-6 ${
              isDragging
                ? 'border-sky-500 bg-sky-50/50'
                : 'border-slate-200 hover:border-indigo-400 hover:bg-white'
            }`}
          >
            <div className="w-16 h-16 bg-white rounded-[1.5rem] shadow-sm border border-slate-50 flex items-center justify-center mb-4 group-hover:scale-105 transition-transform group-hover:shadow-lg">
              {isProcessing ? (
                <Loader2 className="text-sky-600 animate-spin" size={30} />
              ) : (
                <UploadCloud className="text-sky-600" size={30} />
              )}
            </div>
            <p className="text-slate-800 font-extrabold text-base break-all">
              {fileName ? fileName : inputMode === 'office' ? "Sélectionnez un manuscrit Office" : "Sélectionnez un dossier d'images"}
            </p>
            <p className="text-slate-400 text-xs mt-2 font-medium">
              {inputMode === 'office' ? (
                <>
                  Fichiers <span className="font-bold text-slate-500">.DOCX</span> ou{' '}
                  <span className="font-bold text-slate-500">.PPTX</span> (100 % local)
                </>
              ) : (
                <>
                  Dossiers <span className="font-bold text-slate-500">.PNG</span>,{' '}
                  <span className="font-bold text-slate-500">.JPG</span>,{' '}
                  <span className="font-bold text-slate-500">.WEBP</span> ou{' '}
                  <span className="font-bold text-slate-500">.SVG</span> (100 % local)
                </>
              )}
            </p>
            <input
              type="file"
              ref={fileInputRef}
              onChange={(e) => {
                processOfficeFile(e.target.files?.[0]);
                e.target.value = '';
              }}
              accept=".docx,.pptx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation"
              className="hidden"
            />
            <input
              type="file"
              ref={folderInputRef}
              onChange={(e) => {
                processImageFolder(e.target.files);
                e.target.value = '';
              }}
              webkitdirectory=""
              directory=""
              multiple
              className="hidden"
            />
          </div>

          {error && (
            <div className="mb-6 p-4 bg-red-50 border border-red-100 rounded-2xl animate-fade-slide-up">
              <p className="text-red-600 text-[11px] font-black italic text-center">{error}</p>
            </div>
          )}

          {/* Panneau de filtrage & renommage */}
          <div className="space-y-4 animate-fade-slide-up-delayed flex-1 flex flex-col justify-between">
          {inputMode === 'office' && (
            <div className="space-y-4">
              {/* Filtre anti-gabarit et doublons */}
              <label className="bg-white p-4 rounded-2xl border border-slate-100 shadow-sm flex items-start gap-3.5 cursor-pointer hover:border-sky-200 transition-colors select-none">
                <input
                  type="checkbox"
                  checked={ignoreTemplate}
                  onChange={(e) => setIgnoreTemplate(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded accent-sky-600 cursor-pointer shrink-0"
                />
                <div className="space-y-0.5">
                  <span className="text-xs font-black text-slate-700 flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-sky-600" />
                    Ignorer le gabarit & logos récurrents | Doublons
                  </span>
                  <p className="text-[10px] text-slate-400 font-medium leading-relaxed">
                    Écarte les masques PPTX, bandeaux, doublons et pictogrammes répétés (≥ 3 slides).
                  </p>
                </div>
              </label>
              

              {/* Filtre anti-éléments parasites */}
              <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-700 flex items-center gap-2">
                    <SlidersHorizontal size={14} className="text-sky-600" />
                    Filtre anti-icônes / puces
                  </span>
                  <span className="px-2.5 py-0.5 bg-sky-50 text-sky-700 rounded-full text-[11px] font-black">
                    ≥ {minDimension} px
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="600"
                  step="50"
                  value={minDimension}
                  onChange={(e) => setMinDimension(Number(e.target.value))}
                  className="w-full accent-sky-600 cursor-pointer"
                />
                <div className="flex justify-between text-[10px] text-slate-400 font-bold">
                  <span>Tout afficher (0px)</span>
                  <span>
                    {hiddenParasitesCount > 0
                      ? `${hiddenParasitesCount} petit(s) élément(s) masqué(s)`
                      : 'Aucun élément masqué'}
                  </span>
                </div>
              </div>


              {/* Nommage des fichiers extraits */}
              <div className="bg-white p-5 rounded-2xl border border-slate-100 shadow-sm space-y-3">
                <span className="text-xs font-black text-slate-700 flex items-center gap-2">
                  <Sparkles size={14} className="text-sky-600" />
                  Convention de nommage
                </span>
                <div className="flex bg-slate-100 p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setRenameMode('order')}
                    className={`flex-1 py-2 text-[11px] font-bold rounded-lg transition-all ${
                      renameMode === 'order' ? 'bg-white shadow-sm text-sky-700' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Ordre manuscrit (_Fig01)
                  </button>
                  <button
                    type="button"
                    onClick={() => setRenameMode('original')}
                    className={`flex-1 py-2 text-[11px] font-bold rounded-lg transition-all ${
                      renameMode === 'original' ? 'bg-white shadow-sm text-sky-700' : 'text-slate-500 hover:text-slate-700'
                    }`}
                  >
                    Brut archive (image1)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bouton d'export / Enregistrer sous */}
          <div className="pt-4 space-y-2">
              <button
                type="button"
                onClick={handleExport}
                disabled={!canExport || isZipping}
                className={`w-full py-4 rounded-2xl font-black text-xs tracking-widest flex items-center justify-center gap-2.5 transition-all duration-300 ease-in-out ${
                  canExport && !isZipping
                    ? 'bg-sky-600 hover:bg-sky-700 text-white shadow-2xl shadow-indigo-200 hover:translate-y-[-2px]'
                    : 'bg-slate-100 text-slate-300 cursor-not-allowed'
                }`}
              >
                {isZipping ? <Loader2 size={18} className="animate-spin" /> : <Download size={18} />}
                <span>{exportButtonLabel}</span>
              </button>

              {!isFolderMode && selectedExportCount > 0 && activeResizedCount > 0 && (
                <p className="text-center text-[10px] font-bold text-sky-600">
                  + {activeResizedCount} image{activeResizedCount > 1 ? 's' : ''} redimensionnée
                  {activeResizedCount > 1 ? 's' : ''} dans le sous-dossier <span className="font-black">Resized/</span>
                </p>
              )}

              {exportSuccessMsg && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl animate-fade-slide-up">
                  <p className="text-emerald-700 text-[11px] font-black text-center">{exportSuccessMsg}</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* COLONNE DROITE (65%) : Galerie avec indicateurs qualité, sélection & outil Resize */}
        <div
          className="md:w-[65%] p-8 md:p-10 flex flex-col bg-[#FAFAFA] min-h-[560px]"
          style={{ backgroundImage: 'radial-gradient(#E2E8F0 2px, transparent 2px)', backgroundSize: '28px 28px' }}
        >
          {images.length > 0 ? (
            <>
              {/* Barre d'outils supérieure : Filtres par qualité + Tout cocher */}
              <div className="bg-white/90 backdrop-blur-sm p-3.5 rounded-2xl border border-slate-100 shadow-sm mb-6 flex flex-wrap items-center justify-between gap-3 animate-fade-slide-up">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Filter size={14} className="text-slate-400 mr-1" />
                  {[
                    { id: 'all', label: `Toutes (${images.length - hiddenParasitesCount})` },
                    { id: 'hd', label: 'Haute Déf.' },
                    { id: 'warning', label: 'Moyenne' },
                    { id: 'low', label: 'Basse Déf.' }
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQualityFilter(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold transition-all ${
                        qualityFilter === tab.id
                          ? 'bg-sky-600 text-white shadow-sm'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={toggleSelectAllFiltered}
                  className="text-[11px] font-black text-sky-600 hover:text-sky-800 px-2 py-1"
                >
                  {filteredImages.length > 0 && filteredImages.every((img) => selectedIds.has(img.id))
                    ? 'Tout désélectionner'
                    : 'Tout sélectionner'}
                </button>
              </div>

              {/* Grille des médias extraits */}
              <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-3 gap-4 content-start animate-fade-slide-up-delayed">
                {filteredImages.map((img) => {
                  const isSelected = selectedIds.has(img.id);
                  const displayName = renameMode === 'order' ? img.smartName : img.originalName;
                  const currentPreset = resizeSelections[img.id] || 'none';
                  const targetDims =
                    loadedArchive && !loadedArchive.isDocx && !img.isVectorLegacy
                      ? computeTargetDimensions(img.width, img.height, currentPreset)
                      : null;

                  return (
                    <div
                      key={img.id}
                      onClick={() => toggleSelect(img.id)}
                      className={`group bg-white rounded-2xl border transition-all duration-200 cursor-pointer overflow-hidden flex flex-col shadow-sm hover:shadow-md ${
                        isSelected ? 'border-sky-500 ring-2 ring-sky-100' : 'border-slate-200/80 opacity-75 hover:opacity-100'
                      }`}
                    >
                      {/* Zone d'aperçu */}
                      <div className="relative h-40 bg-slate-100/80 flex items-center justify-center p-3 overflow-hidden">
                        {img.isVectorLegacy ? (
                          <div className="text-center text-slate-400">
                            <FileText size={32} className="mx-auto mb-1 text-purple-400" />
                            <span className="text-[10px] font-black uppercase">Fichier {img.extension}</span>
                          </div>
                        ) : (
                          <img
                            src={img.url}
                            alt={displayName}
                            className="max-h-full max-w-full object-contain rounded-lg transition-transform duration-300 group-hover:scale-105"
                          />
                        )}

                        {/* Badge Indicateur Qualité en haut à gauche */}
                        <div
                          title={img.quality.detail}
                          className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black border backdrop-blur-md ${img.quality.badgeClass}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${img.quality.dotClass}`} />
                          {img.quality.label}
                        </div>

                        {/* Case à cocher en haut à droite */}
                        <div
                          className={`absolute top-2.5 right-2.5 w-6 h-6 rounded-lg flex items-center justify-center text-xs font-black transition-colors ${
                            isSelected
                              ? 'bg-sky-600 text-white shadow-sm'
                              : 'bg-white/90 text-transparent border border-slate-300'
                          }`}
                        >
                          ✓
                        </div>
                      </div>

                      {/* Métadonnées et téléchargement unitaire (original) */}
                      <div className="p-3.5 flex items-center justify-between gap-2 bg-white border-t border-slate-50">
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-800 truncate" title={displayName}>
                            {displayName}
                          </p>
                          <p className="text-[10px] font-bold text-slate-400 mt-0.5">
                            {img.slideNum ? `Slide ${img.slideNum} • ` : ''}
                            {img.isVectorLegacy
                              ? `${img.extension} • ${formatBytes(img.sizeBytes)}`
                              : `${img.width} × ${img.height} px • ${img.extension} • ${formatBytes(img.sizeBytes)}`}
                          </p>
                        </div>

                        <a
                          href={img.url}
                          download={displayName}
                          onClick={(e) => e.stopPropagation()}
                          title="Télécharger l'image d'origine"
                          className="p-2 rounded-xl bg-slate-50 hover:bg-sky-50 text-slate-500 hover:text-sky-600 transition-colors shrink-0"
                        >
                          <Download size={15} />
                        </a>
                      </div>

                      {/* Outil de Resize sous le cartouche (uniquement pour le flux .pptx et les formats raster) */}
                      {loadedArchive && !loadedArchive.isDocx && !img.isVectorLegacy && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="px-3.5 pb-3.5 pt-2.5 bg-slate-50/70 border-t border-slate-100 space-y-1.5 cursor-default"
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1">
                              <Maximize2 size={11} className="text-sky-600" />
                              Resize
                            </span>
                            {targetDims && (
                              <span className="text-[10px] font-black text-sky-700 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-full">
                                {targetDims.orientation} → {targetDims.width} × {targetDims.height} px
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5">
                            <select
                              value={currentPreset}
                              onChange={(e) => handlePresetChange(img.id, e.target.value)}
                              className={`flex-1 min-w-0 text-[11px] font-bold rounded-xl px-2.5 py-2 border outline-none transition-colors cursor-pointer ${
                                currentPreset !== 'none'
                                  ? 'bg-sky-50/60 border-sky-300 text-sky-900'
                                  : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                              }`}
                            >
                              {RESIZE_PRESETS.map((preset) => (
                                <option key={preset.id} value={preset.id}>
                                  {preset.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              disabled={!targetDims || downloadingSingleId === img.id}
                              onClick={(e) => handleDownloadSingleResized(e, img, targetDims, displayName)}
                              title={
                                targetDims
                                  ? `Télécharger en ${targetDims.width} × ${targetDims.height} px`
                                  : 'Sélectionnez un format pour télécharger'
                              }
                              className={`p-2 rounded-xl border transition-all shrink-0 ${
                                targetDims
                                  ? 'bg-sky-600 hover:bg-sky-700 border-sky-600 text-white shadow-sm cursor-pointer'
                                  : 'bg-white border-slate-200 text-slate-300 cursor-not-allowed'
                              }`}
                            >
                              {downloadingSingleId === img.id ? (
                                <Loader2 size={15} className="animate-spin" />
                              ) : (
                                <Download size={15} />
                              )}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            /* État vide */
            <div className="flex-1 flex flex-col items-center justify-center text-center opacity-20 select-none">
              <IconImage className="mb-3 text-slate-700" size={72} />
              <p className="font-black uppercase tracking-[0.3em] text-xs text-slate-800">
                Galerie des médias extraits
              </p>
              <p className="text-[11px] font-bold mt-2 text-slate-600">
                Résolution native • Ordre du manuscrit • Export ZIP
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}