/**
 * The "Batch (CSV)" tab: load a CSV, preview and validate every row, choose
 * an output, run all rows one after the other through the Generate button's
 * pipeline (App.runHeightmapExport without UI) and offer batch-report.csv.
 *
 * Texts are German. No analytics are sent from here. Logic without DOM lives
 * in view-model.ts; the run itself in runner.ts and output.ts.
 */
import $ from 'jquery';
import {button, note, pref, section} from '../ui';
import type {SettingValues} from '../url-state';
import type {HeightmapFileSink, HeightmapPipeline, HeightmapRunSummary} from './types';
import {BATCH_VERSION} from './version';
import {BatchValidation, validateCsvText} from './validate';
import {buildTemplateCsv} from './mapping';
import {BatchProgress, BatchRowStatus, BatchRunResult, errorMessage, runBatch} from './runner';
import {
  BatchOutput, BatchOutputKind, DOWNLOADS_HINT, DirectoryOutput, DownloadsOutput, ZipOutput,
  downloadBlob, pickOutputDirectory, supportsDirectoryPicker, zipSizeWarning,
} from './output';
import {REPORT_FILENAME} from './report';
import {
  BatchPlan, PlanRow, RunRowState, buildBatchPlan, canStart, currentRowText, encodingWarning, finishTexts,
  formatBytes, formatPixelSize, overallFraction, plural, rowFileCount, rowProgressText,
  rowRunDetail, runStatusLabel, summaryCounts, summaryTotals, validationLabel,
} from './view-model';

/** What the batch panel needs from the app (App satisfies it). */
export interface BatchAppHost {
  runHeightmapExport(values: SettingValues, sink: HeightmapFileSink, opts: {ui: boolean, onProgress?: (message: string, percent: number) => void}): Promise<HeightmapRunSummary>;
  isExporting(): boolean;
  /** The Generate Heightmap button, disabled while the batch runs. */
  els?: {generate?: JQuery<HTMLElement>};
  /** Restores the Generate button's normal state. */
  doDisEnableControls?(): void;
}

const TEMPLATE_FILENAME = 'heightmap-batch-vorlage.csv';
const MODES: BatchOutputKind[] = ['directory', 'zip', 'downloads'];
const TABLE_COLUMNS = 4;

type RowRefs = {run: JQuery<HTMLElement>, files: JQuery<HTMLElement>, runError: JQuery<HTMLElement>};

/** Small Bulma tag. */
const tag = (text: string, cls: string) => $('<span class="tag is-small">').addClass(cls).text(text);

/** Bulma message block for the panel. */
const message = (level: 'danger' | 'warning' | 'info' | 'success', title: string | null, lines: string[] = []) => {
  const el = $('<article class="message is-small batch-message">').addClass(`is-${level}`);
  const body = $('<div class="message-body">');
  if (title) body.append($('<strong>').text(title));
  if (lines.length) {
    const list = $('<ul>');
    for (const line of lines) list.append($('<li>').text(line));
    body.append(list);
  }
  return el.append(body);
};

export class BatchPanel {
  private readonly panel: JQuery<HTMLElement>;
  private readonly app: BatchAppHost;
  private readonly els: Record<string, JQuery<HTMLElement>> = {};
  private fileInput!: JQuery<HTMLInputElement>;
  private georef!: JQuery<HTMLInputElement>;
  private validation: BatchValidation | null = null;
  private plan: BatchPlan | null = null;
  private fileName = '';
  private rowRefs: RowRefs[] = [];
  private running = false;
  private cancelRequested = false;
  private reportCsv: string | null = null;
  // Progress of the running row
  private rowStartedAt = 0;
  private rowFiles = 0;
  private completed = 0;

  constructor(panel: JQuery<HTMLElement>, app: BatchAppHost) {
    this.panel = panel.addClass('batch-panel');
    this.app = app;
    this.build();
    this.updateStart();
  }

  /* -------------------------------------------------------------- */
  /* Building                                                        */
  /* -------------------------------------------------------------- */

  private build() {
    this.panel.append(
      $('<h2 class="batch-title" id="batch-title">').text(`Batch (CSV) · v${BATCH_VERSION}`),
      note('Jede Zeile der CSV-Datei beschreibt ein Gebiet. Die Heightmaps werden nacheinander erzeugt und unter dem Namen aus der Spalte <code>name</code> gespeichert. '
        + 'Im Batch entstehen nur Heightmaps (mit Georeferenz-Dateien); Texturkarten, 3D-Modelle, OSM-Masken, Bäume, Poster und Höhenlinien bleiben aus. '
        + 'Die Einstellungen im Editor werden nicht verwendet: es gilt nur, was in der CSV steht.'),
    );
    this.buildFileSection();
    this.buildPreviewSection();
    this.buildOutputSection();
    this.buildRunSection();
    this.hookDragAndDrop();
  }

  private buildFileSection() {
    const body = section(this.panel, 'batch-file', 'CSV-Datei');
    this.fileInput = $('<input type="file" id="batch-file" class="batch-file-input" accept=".csv,text/csv,text/plain" hidden>') as JQuery<HTMLInputElement>;
    this.els.choose = button('CSV-Datei wählen …', 'is-small is-primary').attr('id', 'batch-file-button');
    this.els.template = button('Vorlage herunterladen', 'is-small').attr('id', 'batch-template');
    this.els.drop = $('<div class="batch-drop" id="batch-drop">').append(
      $('<p class="batch-drop__text">').text('CSV-Datei hierher ziehen oder'),
      $('<div class="buttons">').append(this.els.choose, this.els.template),
      this.fileInput,
    );
    this.els.fileName = $('<p class="batch-file-name" id="batch-file-name">').text('Keine Datei geladen.');
    body.append(
      this.els.drop,
      this.els.fileName,
      note('Trennzeichen <code>;</code> oder <code>,</code> (automatisch erkannt), UTF-8, Zeilen mit <code>#</code> am Anfang werden übersprungen. '
        + 'Die Vorlage enthält alle Spalten mit einer Beispielzeile.'),
    );

    this.els.choose.on('click', () => {
      if (!this.running) this.fileInput.trigger('click');
    });
    this.fileInput.on('change', () => {
      const file = this.fileInput[0].files?.[0];
      // Allow choosing the same file again after editing it
      this.fileInput.val('');
      if (file) void this.loadFile(file);
    });
    this.els.template.on('click', () => {
      downloadBlob(new Blob([buildTemplateCsv()], {type: 'text/csv;charset=utf-8'}), TEMPLATE_FILENAME);
    });
  }

  private buildPreviewSection() {
    const body = section(this.panel, 'batch-preview', 'Vorschau');
    this.els.previewStatus = (body.data('status') as JQuery<HTMLElement>) ?? $('<span>');
    this.els.fileMessages = $('<div class="batch-file-messages" id="batch-file-messages">');
    this.els.summary = $('<div class="batch-summary" id="batch-summary">');
    this.els.table = $('<table class="table is-narrow is-fullwidth batch-table" id="batch-table">');
    this.els.tableWrap = $('<div class="table-container batch-table-wrap">').append(this.els.table).hide();
    this.els.empty = note('Noch keine CSV-Datei geladen.').addClass('batch-empty');
    body.append(this.els.empty, this.els.fileMessages, this.els.summary, this.els.tableWrap);
  }

  private buildOutputSection() {
    const body = section(this.panel, 'batch-output', 'Ausgabe');
    const canPick = supportsDirectoryPicker();
    const saved = pref.get('batch:mode') as BatchOutputKind | null;
    const initial: BatchOutputKind = saved && MODES.indexOf(saved) >= 0 && (saved !== 'directory' || canPick)
      ? saved
      : (canPick ? 'directory' : 'zip');

    const labels: Record<BatchOutputKind, string> = {
      directory: 'Ordner wählen',
      zip: 'ZIP-Datei',
      downloads: 'Einzelne Downloads',
    };
    const modes = $('<div class="control batch-modes" id="batch-modes" role="radiogroup" aria-label="Ausgabemodus">');
    for (const mode of MODES) {
      const input = $(`<input type="radio" name="batch-mode" id="batch-mode-${mode}">`).attr('value', mode);
      const label = $(`<label class="radio batch-mode" for="batch-mode-${mode}">`).append(input, ' ', document.createTextNode(labels[mode]));
      if (mode === 'directory') {
        label.append($('<span class="batch-mode__hint">').text(canPick
          ? ' – jede Datei wird sofort geschrieben (empfohlen)'
          : ' – nur Chrome/Edge'));
        if (!canPick) {
          input.prop('disabled', true);
          label.addClass('is-disabled');
        }
      }
      input.prop('checked', mode === initial);
      modes.append(label);
    }
    this.els.modes = modes;
    this.els.modeNote = $('<div class="batch-mode-note" id="batch-mode-note">');

    const georefLabel = $('<label class="checkbox batch-georef"><input type="checkbox" id="batch-georef"> </label>');
    georefLabel.append(document.createTextNode('Georeferenz-Dateien (.pgw/.prj) mitschreiben'));
    this.georef = georefLabel.find('input') as JQuery<HTMLInputElement>;
    this.georef.prop('checked', pref.get('batch:georef') !== '0');

    body.append(
      modes,
      this.els.modeNote,
      georefLabel,
      note('Bei GeoTIFF entstehen keine Georeferenz-Dateien, die Lage steckt in der Datei selbst.'),
    );

    modes.on('change', 'input', () => {
      pref.set('batch:mode', this.mode());
      this.updateModeNote();
    });
    this.georef.on('change', () => {
      pref.set('batch:georef', this.georef.prop('checked') ? '1' : '0');
      this.updateFileCounts();
    });
    this.updateModeNote();
  }

  private buildRunSection() {
    const body = section(this.panel, 'batch-run', 'Lauf');
    this.els.start = button('Batch starten', 'is-primary').attr('id', 'batch-start');
    this.els.cancel = button('Abbrechen', 'is-danger is-light').attr('id', 'batch-cancel').hide();
    this.els.startReason = $('<p class="help batch-start-reason" id="batch-start-reason">');
    this.els.progressBox = $('<div class="batch-progress" id="batch-progress-box">').hide();
    this.els.current = $('<p class="batch-current" id="batch-current">');
    this.els.overall = $('<progress class="progress is-primary is-small" id="batch-progress" max="100" value="0">');
    this.els.rowProgress = $('<p class="batch-row-progress" id="batch-row-progress">');
    this.els.progressBox.append(this.els.current, this.els.overall, this.els.rowProgress);
    this.els.result = $('<div class="batch-result" id="batch-result">');
    this.els.report = button('Protokoll herunterladen', 'is-small').attr('id', 'batch-report').hide();
    body.append(
      $('<div class="buttons batch-run-buttons">').append(this.els.start, this.els.cancel),
      this.els.startReason,
      this.els.progressBox,
      this.els.result,
      $('<div class="buttons">').append(this.els.report),
    );

    this.els.start.on('click', () => void this.start());
    this.els.cancel.on('click', () => this.cancel());
    this.els.report.on('click', () => {
      if (this.reportCsv) downloadBlob(new Blob([this.reportCsv], {type: 'text/csv;charset=utf-8'}), REPORT_FILENAME);
    });
    // The other export may have finished since the last check
    this.els.start.parent().on('mouseenter focusin', () => this.updateStart());
  }

  private hookDragAndDrop() {
    const hasFiles = (e: JQuery.TriggeredEvent) => {
      const types = (e.originalEvent as DragEvent | undefined)?.dataTransfer?.types;
      return !!types && Array.prototype.indexOf.call(types, 'Files') >= 0;
    };
    let depth = 0;
    this.panel.on('dragenter', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth++;
      this.els.drop.addClass('is-dragover');
    });
    this.panel.on('dragover', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      const dt = (e.originalEvent as DragEvent).dataTransfer;
      if (dt) dt.dropEffect = this.running ? 'none' : 'copy';
    });
    this.panel.on('dragleave', (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) this.els.drop.removeClass('is-dragover');
    });
    this.panel.on('drop', (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      this.els.drop.removeClass('is-dragover');
      if (this.running) return;
      const file = (e.originalEvent as DragEvent).dataTransfer?.files?.[0];
      if (file) void this.loadFile(file);
    });
  }

  /* -------------------------------------------------------------- */
  /* Loading and preview                                             */
  /* -------------------------------------------------------------- */

  private async loadFile(file: File) {
    if (this.running) return;
    let text: string;
    try {
      text = await file.text();
    } catch (e) {
      this.validation = null;
      this.plan = null;
      this.fileName = file.name;
      this.els.fileName.text(`${file.name}: konnte nicht gelesen werden.`);
      this.els.fileMessages.empty().append(message('danger', 'Die Datei konnte nicht gelesen werden.', [errorMessage(e)]));
      this.renderPreview();
      return;
    }
    this.fileName = file.name;
    this.els.fileName.text(`${file.name} (${formatBytes(file.size)})`);
    this.validation = validateCsvText(text);
    this.plan = buildBatchPlan(this.validation, location.href);
    const hint = encodingWarning(text);
    this.renderPreview(hint ? [hint] : []);
    this.resetRunView();
  }

  private renderPreview(extraWarnings: string[] = []) {
    const v = this.validation;
    const plan = this.plan;
    this.rowRefs = [];
    this.els.table.empty();
    this.els.summary.empty();
    if (!v || !plan) {
      this.els.tableWrap.hide();
      this.els.empty.show();
      this.els.previewStatus.text('').removeClass('is-on');
      this.updateModeNote();
      this.updateStart();
      return;
    }
    this.els.empty.hide();

    // Messages for the whole file
    const fileMessages = this.els.fileMessages.empty();
    const errors = v.fileMessages.filter(m => m.level === 'error').map(m => (m.line !== null ? `Zeile ${m.line}: ` : '') + m.message);
    const warnings = extraWarnings.concat(v.fileMessages.filter(m => m.level === 'warning').map(m => (m.line !== null ? `Zeile ${m.line}: ` : '') + m.message));
    if (errors.length) fileMessages.append(message('danger', 'Fehler in der Datei', errors));
    if (warnings.length) fileMessages.append(message('warning', 'Hinweise zur Datei', warnings));
    if (v.unknownColumns.length) {
      fileMessages.append(note(`Unbekannte Spalten (werden ignoriert): ${v.unknownColumns.map(c => `<code>${$('<span>').text(c).html()}</code>`).join(', ')}`).addClass('batch-unknown-columns'));
    }

    this.els.summary.append(
      $('<p class="batch-summary__counts">').text(summaryCounts(v.summary)),
      $('<p class="batch-summary__totals">').text(summaryTotals(v, this.includeGeoref())),
    );
    this.els.previewStatus
      .text(v.summary.total ? `${v.summary.runnable}/${v.summary.total} gültig` : '')
      .toggleClass('is-on', v.summary.runnable > 0);

    if (!plan.rows.length) {
      this.els.tableWrap.hide();
    } else {
      this.els.table.append($('<thead>').append($('<tr>').append(
        ['Zeile', 'Name', 'Prüfung', 'Lauf']
          .map((h, i) => $('<th>').text(h).attr('title', [
            'Zeile in der CSV-Datei',
            'Name aus der CSV (→ bereinigter Dateiname); darunter Pixel, Dateien, Quellkacheln, geschätzte Größe und der Link in den Editor',
            'Ergebnis der Prüfung',
            'Status im Lauf',
          ][i])),
      )));
      const tbody = $('<tbody>');
      for (const planRow of plan.rows) {
        this.appendRow(tbody, planRow);
      }
      this.els.table.append(tbody);
      this.els.tableWrap.show();
    }
    this.updateModeNote();
    this.updateStart();
  }

  private appendRow(tbody: JQuery<HTMLElement>, planRow: PlanRow) {
    const {row} = planRow;
    const status = validationLabel(row.status);
    const tr = $('<tr class="batch-row">').attr('data-line', row.line).addClass(`is-${row.status}`);
    const name = $('<td class="batch-row__name">').append($('<span>').text(row.name || '(leer)'));
    if (row.safeName && row.safeName !== row.name) {
      name.append($('<span class="batch-row__clean">').text(`→ ${row.safeName}`));
    }
    const run = $('<td class="batch-row__run">');
    tr.append(
      $('<td class="batch-row__line">').text(String(row.line)),
      name,
      $('<td class="batch-row__status">').append(tag(status.text, status.tagClass)),
      run,
    );
    tbody.append(tr);

    // Second line: estimate and editor link in small print, then the messages (and later the run's error)
    const e = row.estimate;
    const facts = $('<div class="batch-row__facts">');
    const files = $('<span class="batch-row__files">');
    if (e) {
      const pixels = $('<span class="batch-row__pixels">').text(`${formatPixelSize(e.width, e.height)} px`);
      if (e.heightTrimmed) {
        pixels.append(' ', $('<span class="batch-row__trimmed" title="Die Höhe wird nahe dem Pol gekürzt, wie im Editor.">').text('(gekürzt)'));
      }
      facts.append(
        pixels,
        files,
        $('<span class="batch-row__tiles" title="Zu ladende Quellkacheln (256 px)">').text(plural(e.sourceTiles, 'Kachel', 'Kacheln')),
        $('<span class="batch-row__size" title="Geschätzte Größe der Heightmap(s), unkomprimiert">').text(formatBytes(e.approxBytes)),
      );
    }
    if (planRow.editorUrl) {
      facts.append($('<a class="batch-editor-link" target="_blank" rel="noopener" title="Diese Zeile im normalen Editor öffnen (neuer Tab)">')
        .attr('href', planRow.editorUrl).text('Im Editor öffnen'));
    }
    const detailRow = $('<tr class="batch-row-details">').attr('data-line', row.line).addClass(`is-${row.status}`);
    const cell = $(`<td colspan="${TABLE_COLUMNS}">`);
    const list = $('<ul class="batch-row__messages">');
    for (const err of row.errors) list.append($('<li class="is-error">').text(err));
    for (const warn of row.warnings) list.append($('<li class="is-warning">').text(warn));
    const runError = $('<li class="is-error batch-run-error">').hide();
    list.append(runError);
    if (facts.children().length) cell.append(facts);
    cell.append(list);
    detailRow.append(cell);
    tbody.append(detailRow);

    if (planRow.jobIndex === null) {
      run.append(tag(runStatusLabel('skipped').text, runStatusLabel('skipped').tagClass).addClass('batch-run-tag')).addClass('is-idle');
    }
    const refs: RowRefs = {run, files, runError};
    this.rowRefs.push(refs);
    this.setFilesCell(files, planRow);
  }

  private setFilesCell(cell: JQuery<HTMLElement>, planRow: PlanRow) {
    const count = rowFileCount(planRow.row, this.includeGeoref());
    cell.text(count === null ? '' : plural(count, 'Datei', 'Dateien'));
  }

  private updateFileCounts() {
    if (!this.plan || !this.validation) return;
    this.plan.rows.forEach((planRow, i) => this.setFilesCell(this.rowRefs[i].files, planRow));
    this.els.summary.find('.batch-summary__totals').text(summaryTotals(this.validation, this.includeGeoref()));
  }

  /* -------------------------------------------------------------- */
  /* Output mode                                                     */
  /* -------------------------------------------------------------- */

  private mode(): BatchOutputKind {
    const value = this.els.modes.find('input:checked').val();
    return MODES.indexOf(value as BatchOutputKind) >= 0 ? value as BatchOutputKind : 'zip';
  }

  private includeGeoref(): boolean {
    return !!this.georef?.prop('checked');
  }

  private updateModeNote() {
    const box = this.els.modeNote;
    if (!box) return;
    box.empty();
    const mode = this.mode();
    if (mode === 'directory') {
      box.append(note('Beim Start fragt der Browser nach dem Zielordner. Kachel-Exporte bekommen einen Unterordner mit dem Namen der Zeile. Das Protokoll <code>batch-report.csv</code> kommt mit in den Ordner.'));
    } else if (mode === 'zip') {
      box.append(note('Alle Dateien kommen am Ende in eine ZIP-Datei. Sie entsteht komplett im Arbeitsspeicher.'));
      const warning = zipSizeWarning(this.validation?.summary.approxBytes ?? 0);
      if (warning.level !== 'none') {
        box.append(message(warning.level === 'critical' ? 'danger' : 'warning', null, [warning.message]).addClass('batch-zip-warning').attr('id', 'batch-zip-warning'));
      }
    } else {
      box.append(message('info', null, [DOWNLOADS_HINT]).addClass('batch-downloads-hint'));
    }
  }

  /* -------------------------------------------------------------- */
  /* Running                                                         */
  /* -------------------------------------------------------------- */

  private updateStart() {
    const check = canStart({
      hasFile: !!this.validation,
      runnable: this.plan?.jobs.length ?? 0,
      running: this.running,
      otherExportRunning: this.app.isExporting() && !this.running,
    });
    this.els.start.prop('disabled', !check.ok);
    this.els.startReason.text(this.running ? '' : check.reason);
    return check;
  }

  private resetRunView() {
    this.reportCsv = null;
    this.els.report.hide();
    this.els.result.empty();
    this.els.progressBox.hide();
    this.els.overall.attr('value', 0);
  }

  private setLocked(locked: boolean) {
    this.els.choose.prop('disabled', locked);
    this.els.modes.find('input').each((_, el) => {
      const input = $(el);
      input.prop('disabled', locked || (input.val() === 'directory' && !supportsDirectoryPicker()));
    });
    this.georef.prop('disabled', locked);
    this.els.drop.toggleClass('is-disabled', locked);
    this.els.cancel.toggle(locked).prop('disabled', false).text('Abbrechen');
  }

  /** Keep the Generate Heightmap button disabled while the batch runs. */
  private holdGenerateButton() {
    this.app.els?.generate?.prop('disabled', true);
  }

  private releaseGenerateButton() {
    if (this.app.doDisEnableControls) this.app.doDisEnableControls();
    else this.app.els?.generate?.prop('disabled', false);
  }

  private readonly onBeforeUnload = (e: BeforeUnloadEvent) => {
    e.preventDefault();
    // Older browsers need a return value to show the dialog
    e.returnValue = '';
    return '';
  };

  private async start() {
    if (this.running) return;
    const check = this.updateStart();
    if (!check.ok || !this.plan) {
      if (check.reason) this.els.startReason.text(check.reason);
      return;
    }
    const plan = this.plan;
    const mode = this.mode();
    const startedAt = new Date();

    let output: BatchOutput;
    if (mode === 'directory') {
      // Must be called straight from the click (user activation)
      let handle;
      try {
        handle = await pickOutputDirectory();
      } catch (e) {
        this.els.result.empty().append(message('danger', 'Der Ordner konnte nicht geöffnet werden.', [errorMessage(e)]));
        return;
      }
      if (!handle) {
        this.els.startReason.text('Kein Ordner gewählt – der Batch wurde nicht gestartet.');
        return;
      }
      output = new DirectoryOutput(handle);
      // Another export may have started while the dialog was open
      if (this.app.isExporting()) {
        this.updateStart();
        return;
      }
    } else if (mode === 'zip') {
      output = new ZipOutput({startedAt});
    } else {
      output = new DownloadsOutput();
    }

    this.running = true;
    this.cancelRequested = false;
    this.completed = 0;
    this.resetRunView();
    this.setLocked(true);
    this.updateStart();
    this.holdGenerateButton();
    window.addEventListener('beforeunload', this.onBeforeUnload);
    this.els.progressBox.show();
    this.els.current.text(`Start: ${plural(plan.jobs.length, 'Zeile', 'Zeilen')} …`);
    this.els.rowProgress.text('');
    plan.rows.forEach((planRow, i) => {
      if (planRow.jobIndex !== null) {
        this.setRunCell(i, 'pending');
        // Clear the error of an earlier run; the line stays only for validation messages
        this.rowRefs[i].runError.hide().text('');
      }
    });

    const pipeline: HeightmapPipeline = (values, sink) => this.app.runHeightmapExport(values, sink, {
      ui: false,
      onProgress: (msg, percent) => this.onPipelineProgress(msg, percent),
    });

    let result: BatchRunResult | null = null;
    try {
      result = await runBatch(plan.jobs, pipeline, output, {
        includeGeoref: this.includeGeoref(),
        onProgress: (p) => this.onBatchProgress(p),
        signal: () => this.cancelRequested,
        startedAt,
        skippedRows: plan.skippedRows,
      });
    } catch (e) {
      // runBatch reports row failures in its result; this is unexpected
      this.els.result.empty().append(message('danger', 'Der Batch wurde unerwartet beendet.', [errorMessage(e)]));
    } finally {
      this.running = false;
      window.removeEventListener('beforeunload', this.onBeforeUnload);
      this.setLocked(false);
      this.releaseGenerateButton();
      this.updateStart();
    }
    if (result) this.showResult(result, plan, mode);
  }

  private cancel() {
    if (!this.running || this.cancelRequested) return;
    this.cancelRequested = true;
    this.els.cancel.prop('disabled', true).text('Wird nach der aktuellen Zeile gestoppt …');
  }

  /** Table index (CSV row) of a job. */
  private rowIndexOfJob(jobIndex: number): number {
    return this.plan ? this.plan.rows.findIndex(r => r.jobIndex === jobIndex) : -1;
  }

  private setRunCell(rowIndex: number, state: RunRowState, detail = '', title = '') {
    const refs = this.rowRefs[rowIndex];
    if (!refs) return;
    const label = runStatusLabel(state);
    refs.run.empty().removeClass('is-idle').append(tag(label.text, label.tagClass).addClass('batch-run-tag'));
    if (detail) refs.run.append($('<span class="batch-row__run-detail">').text(detail));
    refs.run.attr('title', title || null);
    refs.run.closest('tr').next('.batch-row-details').addBack().toggleClass('is-running', state === 'running');
  }

  private onBatchProgress(p: BatchProgress) {
    this.holdGenerateButton();
    this.completed = p.completed;
    if (p.phase === 'finished') {
      // The result box below shows the final summary
      this.els.overall.attr('value', 100);
      this.els.rowProgress.text('');
      return;
    }
    const rowIndex = this.rowIndexOfJob(p.index);
    const state: BatchRowStatus = p.statuses[p.index];
    if (p.phase === 'row-start') {
      this.rowStartedAt = Date.now();
      this.rowFiles = 0;
      this.els.current.text(currentRowText(p.index, p.total, p.job?.name ?? ''));
      this.els.rowProgress.text(rowProgressText('', 0));
      this.setRunCell(rowIndex, 'running');
    } else if (p.phase === 'file') {
      this.rowFiles++;
      this.setRunCell(rowIndex, 'running', plural(this.rowFiles, 'Datei', 'Dateien'));
    } else if (p.phase === 'row-end') {
      this.setRunCell(rowIndex, state, rowRunDetail(Date.now() - this.rowStartedAt, this.rowFiles), state === 'error' ? p.message : '');
      this.els.rowProgress.text(p.message);
    }
    this.els.overall.attr('value', Math.round(overallFraction(this.completed, p.total, 0) * 100));
  }

  private onPipelineProgress(msg: string, percent: number) {
    if (!this.running) return;
    this.els.rowProgress.text(rowProgressText(msg, percent));
    const total = this.plan?.jobs.length ?? 0;
    this.els.overall.attr('value', Math.round(overallFraction(this.completed, total, percent) * 100));
  }

  private showResult(result: BatchRunResult, plan: BatchPlan, mode: BatchOutputKind) {
    // The runner's results are authoritative: durations, files and errors per row
    result.results.forEach((r, jobIndex) => {
      const rowIndex = this.rowIndexOfJob(jobIndex);
      const refs = this.rowRefs[rowIndex];
      if (!refs) return;
      this.setRunCell(rowIndex, r.status, r.status === 'cancelled' ? '' : rowRunDetail(r.durationMs, r.files.length), r.files.join('\n'));
      if (r.error && r.status === 'error') {
        refs.runError.text(`Lauf: ${r.error}`).show();
      }
    });

    const texts = finishTexts(result, plan.skippedRows.length, mode);
    const box = this.els.result.empty();
    box.append(message(texts.level, texts.title, texts.lines));
    const problems: string[] = [];
    if (result.finishError) problems.push(result.finishError);
    if (result.reportError) problems.push(result.reportError);
    if (problems.length) box.append(message('danger', 'Probleme beim Speichern', problems));
    // The summary is shown once, in the result box
    this.els.progressBox.hide();

    // Only the report text is kept; every heightmap is already saved
    this.reportCsv = result.reportCsv;
    this.els.report.show();
  }
}

/** Builds the batch tab in the given panel. */
export const mountBatchPanel = (panel: JQuery<HTMLElement> | undefined, app: BatchAppHost): BatchPanel | null =>
  panel && panel.length ? new BatchPanel(panel, app) : null;
