export function compactTask<T extends { extraFields: unknown }>(task: T) {
  const extra = task.extraFields as Record<string, any> | null;
  return { ...task, _compact: true, description: null, checklist: null,
    extraFields: extra ? { taskCategory: extra.taskCategory, monday: extra.monday ? { group: extra.monday.group, sourceFile: extra.monday.sourceFile } : undefined, materialSubmission: !!extra.materialSubmission } : null,
  };
}
