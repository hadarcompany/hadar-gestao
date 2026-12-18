"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Modal } from "@/components/ui/modal";
import { Input } from "@/components/ui/input";
import { MentionTextarea } from "@/components/tasks/mention-textarea";
import { SelectField } from "@/components/ui/select-field";
import { MultiSelect } from "@/components/ui/multi-select";
import {
  TASK_TEMPLATES,
  TASK_TYPES,
  STATUS_OPTIONS,
  PRIORITY_OPTIONS,
  generateChecklist,
  type TaskType,
  type ChecklistItem,
} from "@/lib/task-templates";
import { areaForType, defaultAssigneeFor } from "@/lib/areas";
import { useAreas } from "@/contexts/areas-context";
import { IMAGE_FILE_ACCEPT, isImageFile } from "@/lib/image-files";
import { addTaskImages, transferredFiles } from "@/lib/task-images";
import { Plus, Trash2, GripVertical, ImagePlus, X } from "lucide-react";
import { TaskCategoryField } from "@/components/tasks/task-category-field";
import { TaskRecurrenceFields } from "@/components/tasks/task-recurrence-fields";
import type { Recurrence } from "@/lib/workflows/schedule";
import { localDay } from "@/lib/workflows/schedule";
import { defaultTaskRecurrence } from "@/lib/workflows/recurring-tasks";

interface User { id: string; name: string; email?: string | null; }
interface Client { id: string; name: string; }
interface ProjectOption { id: string; name: string; status: string; clientId: string | null }

interface CreateTaskModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
  users: User[];
  clients: Client[];
  initialClientId?: string;
  initialPublishDate?: string;
  initialDueDate?: string;
  initialProjectId?: string;
  recurringOnly?: boolean;
}

export function CreateTaskModal({ open, onClose, onCreated, users, clients, initialClientId, initialPublishDate, initialProjectId, initialDueDate, recurringOnly = false }: CreateTaskModalProps) {
  const { areas } = useAreas();
  const [loading, setLoading] = useState(false);
  const [taskType, setTaskType] = useState<string>("");
  const [category, setCategory] = useState("");
  const [recurrence, setRecurrence] = useState<Recurrence | null>(null);
  const [title, setTitle] = useState("");
  const [clientId, setClientId] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);
  // Enquanto ninguém mexe nos responsáveis, eles seguem o padrão da área escolhida.
  const [assigneesTouched, setAssigneesTouched] = useState(false);
  const [area, setArea] = useState("");
  const [projectId, setProjectId] = useState("");
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const selectedProject = projects.find(project => project.id === projectId);
  const projectClientId = selectedProject ? selectedProject.clientId || "" : (projectId && projectId === initialProjectId ? initialClientId || "" : "");
  const effectiveClientId = projectClientId || clientId;
  const [status, setStatus] = useState("PENDING");
  const [priority, setPriority] = useState("MEDIUM");
  const [startDate, setStartDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [publishDate, setPublishDate] = useState("");
  const [isExtra, setIsExtra] = useState(false);
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [estimatedTime, setEstimatedTime] = useState("");
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [extraFields, setExtraFields] = useState<Record<string, string | string[]>>({});
  const [newChecklistItem, setNewChecklistItem] = useState("");
  const [images, setImages] = useState<File[]>([]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [draggingImages, setDraggingImages] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imagesRef = useRef<File[]>([]);
  const dragDepth = useRef(0);
  const submitting = useRef(false);
  const createdTaskId = useRef<string | null>(null);

  const selectImages = useCallback((files: FileList | File[] | null) => {
    if (!files || submitting.current) return [];
    const result = addTaskImages(imagesRef.current, Array.from(files));
    imagesRef.current = result.files;
    setImages(result.files);
    setUploadError(result.error);
    return result.added;
  }, []);

  function removeImage(index: number) {
    if (submitting.current) return;
    imagesRef.current = imagesRef.current.filter((_, i) => i !== index);
    setImages(imagesRef.current);
    setUploadError(null);
  }

  // Reset on open
  useEffect(() => {
    if (open) {
      setTaskType(""); setCategory(""); setRecurrence(recurringOnly ? defaultTaskRecurrence(initialDueDate || localDay()) : null); setTitle(""); setClientId(initialClientId || ""); setAssigneeIds([]);
      setAssigneesTouched(false); setArea(""); setProjectId(initialProjectId || "");
      setStatus("PENDING"); setPriority("MEDIUM"); setStartDate(""); setDueDate(initialDueDate || (recurringOnly ? localDay() : ""));
      setPublishDate(initialPublishDate || ""); setIsExtra(false);
      setDescription(""); setTags([]); setEstimatedTime(""); setChecklist([]);
      setExtraFields({}); setNewChecklistItem(""); setImages([]); setUploadError(null);
      imagesRef.current = []; dragDepth.current = 0; createdTaskId.current = null;
      setDraggingImages(false);
    }
  }, [open, initialClientId, initialPublishDate, initialProjectId, initialDueDate, recurringOnly]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    fetch("/api/projects?summary=1", { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : []))
      .then(data => { if (!controller.signal.aborted) setProjects(data); })
      .catch(() => { if (!controller.signal.aborted) setProjects([]); });
    return () => controller.abort();
  }, [open]);

  // Load template when type changes
  useEffect(() => {
    if (!taskType) return;
    const template = TASK_TEMPLATES[taskType as TaskType];
    if (template) {
      setTitle(template.defaultTitle);
      setChecklist(generateChecklist(template.checklist));
      setExtraFields({});
    }
    const typeArea = areaForType(taskType);
    if (typeArea) setArea(typeArea);
  }, [taskType]);

  useEffect(() => {
    if (!open || assigneesTouched) return;
    const suggested = defaultAssigneeFor(area, users);
    setAssigneeIds(suggested ? [suggested] : []);
  }, [open, area, users, assigneesTouched]);

  function chooseProject(id: string) {
    setProjectId(id);
    const project = projects.find((p) => p.id === id);
    if (project?.clientId) setClientId(project.clientId);
  }

  function addChecklistItem() {
    if (!newChecklistItem.trim()) return;
    setChecklist([...checklist, { id: `custom-${Date.now()}`, text: newChecklistItem.trim(), checked: false }]);
    setNewChecklistItem("");
  }

  function removeChecklistItem(id: string) {
    setChecklist(checklist.filter((c) => c.id !== id));
  }

  function updateSlideIdea(index: number, value: string) {
    const current = (extraFields.slide_ideas as string[]) || [];
    const updated = [...current];
    updated[index] = value;
    setExtraFields({ ...extraFields, slide_ideas: updated });
  }

  async function handleSubmit() {
    if (!title.trim() || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    setUploadError(null);

    try {
      if (recurringOnly && !recurrence) throw new Error("Configure a frequência da tarefa recorrente.");
      if (recurrence && !dueDate) throw new Error("Informe a Data Entrega da primeira tarefa antes de ativar a repetição.");
      if (!createdTaskId.current) {
        const res = await fetch("/api/tasks", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title, type: taskType || null, description, status, priority,
            startDate: startDate || null, dueDate: dueDate || null,
            publishDate: publishDate || null, isExtra,
            estimatedTime: estimatedTime || null,
            checklist, extraFields: category ? { ...extraFields, taskCategory: category } : Object.keys(extraFields).length > 0 ? extraFields : null,
            tags, clientId: effectiveClientId || null, assigneeIds,
            area: area || null, projectId: projectId || null,
            workflow: recurrence ? { recurrence, leadMinutes: null, dueTime: recurrence.time } : null,
          }),
        });

        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Não foi possível criar a tarefa");
        const created = await res.json();
        createdTaskId.current = created.id;
      }
      for (const image of [...imagesRef.current]) {
        const fd = new FormData();
        fd.append("file", image);
        const upload = await fetch(`/api/tasks/${createdTaskId.current}/attachments`, { method: "POST", body: fd });
        if (!upload.ok) {
          const result = await upload.json().catch(() => ({}));
          const reason = result.error || (upload.status === 413 ? "O servidor recusou o tamanho do arquivo." : "Não foi possível enviar o arquivo.");
          throw new Error(`${image.name}: ${reason} A tarefa já foi criada; tente enviar as imagens restantes novamente.`);
        }
        imagesRef.current = imagesRef.current.filter((file) => file !== image);
        setImages([...imagesRef.current]);
      }
      onCreated();
      onClose();
    } catch (e) {
      setUploadError((e as Error).message);
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    function onPaste(event: ClipboardEvent) {
      if (event.defaultPrevented) return;
      const files = transferredFiles(event.clipboardData).filter(isImageFile);
      if (files.length) { event.preventDefault(); selectImages(files); }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, selectImages]);

  const currentTemplate = taskType ? TASK_TEMPLATES[taskType as TaskType] : null;
  const slideCount = parseInt((extraFields.qtd_slides as string) || "0") || 0;
  const suggestedByArea = !assigneesTouched && area && assigneeIds.length > 0;

  return (
    <Modal open={open} onClose={() => { if (!submitting.current) onClose(); }} title={recurringOnly ? "Criar tarefa recorrente" : "Criar Tarefa"} size="xl">
      <div
        className="space-y-6"
        onDragEnter={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          dragDepth.current += 1;
          if (!submitting.current) setDraggingImages(true);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.dataTransfer.dropEffect = submitting.current ? "none" : "copy";
        }}
        onDragLeave={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDraggingImages(false);
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          dragDepth.current = 0;
          setDraggingImages(false);
          selectImages(transferredFiles(event.dataTransfer));
        }}
      >
        {/* Task Type */}
        <SelectField
          label="Tipo de Tarefa"
          value={taskType}
          onChange={setTaskType}
          placeholder="Selecione o tipo..."
          options={TASK_TYPES.map((t) => ({ value: t, label: TASK_TEMPLATES[t].label }))}
        />

        {/* Universal Fields - 2 columns */}
        <TaskCategoryField value={category} onChange={setCategory} />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input label="Título" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Título da tarefa" />
          <SelectField
            label="Cliente"
            value={effectiveClientId}
            onChange={setClientId}
            disabled={!!projectClientId}
            placeholder="Selecione..."
            options={clients.map((c) => ({ value: c.id, label: c.name }))}
          />
        </div>

        <div
          tabIndex={0}
          role="region"
          aria-label="Imagens da tarefa: selecione, arraste ou cole com Ctrl+V"
          className={`border-2 border-dashed rounded-xl p-4 transition-colors focus:outline-none focus:ring-2 focus:ring-accent/40 ${draggingImages ? "border-accent bg-accent/10" : "border-gray-200 bg-gray-50"}`}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wider">Imagens da tarefa</p>
              <p className="text-xs text-gray-500 mt-1">{draggingImages ? "Solte as imagens aqui para adicionar." : "Arraste imagens para cá ou copie e cole com Ctrl+V."}</p>
              <p className="text-[11px] text-gray-400 mt-0.5">Até 10 imagens, incluindo HEIC, com no máximo 8 MB cada.</p>
            </div>
            <button type="button" disabled={loading} onClick={() => imageInputRef.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-accent bg-accent/10 hover:bg-accent/20 rounded-lg disabled:opacity-50 shrink-0">
              <ImagePlus size={14} /> Selecionar imagens
            </button>
            <input ref={imageInputRef} type="file" accept={IMAGE_FILE_ACCEPT} disabled={loading} multiple className="hidden" onChange={(e) => { selectImages(e.target.files); e.target.value = ""; }} />
          </div>
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2 mt-3">
              {images.map((image, index) => (
                <span key={`${image.name}-${index}`} className="inline-flex items-center gap-1.5 max-w-full px-2.5 py-1.5 text-xs text-gray-600 bg-white border border-gray-200 rounded-lg">
                  <span className="truncate max-w-[180px]">{image.name}</span>
                  <button type="button" disabled={loading} onClick={() => removeImage(index)} className="text-gray-400 hover:text-red-600" title="Remover imagem">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <p aria-live="polite" className="text-[11px] text-gray-500 mt-2">{images.length}/10 imagens selecionadas. Serão anexadas ao criar a tarefa.</p>
          {uploadError && <p role="alert" className="text-xs text-red-600 mt-2">{uploadError}</p>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <SelectField
            label="Área"
            value={area}
            onChange={setArea}
            placeholder="Sem área"
            options={areas.map((a) => ({ value: a.id, label: a.name }))}
          />
          <SelectField
            label="Projeto"
            value={projectId}
            onChange={chooseProject}
            placeholder="Sem projeto"
            options={projects
              .filter((p) => p.status !== "CONCLUIDO" || p.id === projectId)
              .map((p) => ({ value: p.id, label: p.name }))}
          />
        </div>

        <div>
          <MultiSelect
            label="Responsável(is)"
            options={users.map((u) => ({ value: u.id, label: u.name }))}
            value={assigneeIds}
            onChange={(v) => { setAssigneesTouched(true); setAssigneeIds(v); }}
            placeholder="Selecione responsáveis..."
          />
          {suggestedByArea && <p className="text-[11px] text-gray-400 mt-1">Sugerido pela área. Você pode trocar.</p>}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <SelectField label="Status" value={status} onChange={setStatus} options={STATUS_OPTIONS.map((s) => ({ value: s.value, label: s.label }))} />
          <SelectField label="Prioridade" value={priority} onChange={setPriority} options={PRIORITY_OPTIONS.map((p) => ({ value: p.value, label: p.label }))} />
          <Input label="Data Início" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          <Input label="Data Entrega" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </div>
        <TaskRecurrenceFields value={recurrence} onChange={setRecurrence} disabled={loading} required={recurringOnly} />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Data de Publicação (calendário de conteúdo)"
            type="date"
            value={publishDate}
            onChange={(e) => setPublishDate(e.target.value)}
          />
          <label className="flex items-center gap-2 mt-6 text-sm text-gray-600 cursor-pointer">
            <input type="checkbox" checked={isExtra} onChange={(e) => setIsExtra(e.target.checked)} className="rounded accent-current text-accent" />
            Marcar como demanda extra (acima do combinado)
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-gray-500 uppercase tracking-wider font-medium">Descrição</label>
            <MentionTextarea
              value={description}
              onChange={setDescription}
              users={users}
              rows={4}
              ariaLabel="Descrição da tarefa"
              placeholder="Detalhes da tarefa… use @ para marcar alguém"
              className="bg-gray-100"
              onPasteImages={(files, cursor) => {
                const valid = selectImages(files);
                if (!valid.length) return;
                const labels = valid.map((file) => `[Imagem anexada: ${file.name || "imagem colada"}]`).join("\n");
                const insertion = `${cursor > 0 && !description.slice(0, cursor).endsWith("\n") ? "\n" : ""}${labels}\n`;
                setDescription(description.slice(0, cursor) + insertion + description.slice(cursor));
              }}
            />
          </div>
          <div className="space-y-4">
            <Input label="Tempo Estimado (horas)" type="number" step="0.5" value={estimatedTime} onChange={(e) => setEstimatedTime(e.target.value)} placeholder="Ex: 2.5" />
            <MultiSelect label="Tags" options={[]} value={tags} onChange={setTags} placeholder="Adicione tags..." allowCustom />
          </div>
        </div>

        {/* Extra Fields for specific types */}
        {currentTemplate?.extraFields && (
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
            <h3 className="text-xs text-gray-500 uppercase tracking-wider font-medium mb-3">
              Campos Extras — {currentTemplate.label}
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {currentTemplate.extraFields
                .filter((f) => f.type === "number")
                .map((field) => (
                  <Input
                    key={field.key}
                    label={field.label}
                    type="number"
                    min="0"
                    value={(extraFields[field.key] as string) || ""}
                    onChange={(e) => setExtraFields({ ...extraFields, [field.key]: e.target.value })}
                  />
                ))}
            </div>
            {/* Slide ideas for carrossel */}
            {currentTemplate.extraFields.some((f) => f.type === "slides") && slideCount > 0 && (
              <div className="mt-4 space-y-2">
                <label className="block text-xs text-gray-500 uppercase tracking-wider font-medium">
                  Ideia por Slide
                </label>
                {Array.from({ length: slideCount }).map((_, i) => (
                  <Input
                    key={i}
                    placeholder={`Slide ${i + 1}`}
                    value={((extraFields.slide_ideas as string[]) || [])[i] || ""}
                    onChange={(e) => updateSlideIdea(i, e.target.value)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Checklist */}
        {(checklist.length > 0 || taskType === "tarefa_generica") && (
          <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
            <h3 className="text-xs text-gray-500 uppercase tracking-wider font-medium mb-3">Checklist</h3>
            <div className="space-y-1.5">
              {checklist.map((item) => (
                <div key={item.id} className="flex items-center gap-2 group py-1">
                  <GripVertical size={14} className="text-gray-400 shrink-0" />
                  <span className="text-sm text-gray-600 flex-1">{item.text}</span>
                  <button
                    onClick={() => removeChecklistItem(item.id)}
                    className="p-1 rounded opacity-0 group-hover:opacity-100 hover:bg-red-500/10 text-gray-400 hover:text-red-600 transition-all"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-2 mt-3">
              <input
                value={newChecklistItem}
                onChange={(e) => setNewChecklistItem(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addChecklistItem(); } }}
                placeholder="Adicionar item..."
                className="flex-1 px-3 py-1.5 bg-gray-100 border border-gray-200 rounded-lg text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:border-accent-dark/50"
              />
              <button
                onClick={addChecklistItem}
                className="px-3 py-1.5 bg-accent/20 text-accent rounded-lg text-sm hover:bg-accent/30 transition-colors"
              >
                <Plus size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2 border-t border-gray-200">
          <button
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 text-sm text-gray-500 hover:text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={loading || !title.trim()}
            className="px-6 py-2 text-sm bg-accent hover:bg-accent-dark disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium rounded-lg transition-colors"
          >
            {loading ? "Salvando..." : createdTaskId.current ? "Tentar anexar novamente" : "Criar Tarefa"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
