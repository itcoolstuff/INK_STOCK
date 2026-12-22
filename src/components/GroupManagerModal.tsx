import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import type { Product, ProductGroup } from '../types/inventory';
import { ConfirmDialog } from './ConfirmDialog';

interface GroupManagerModalProps {
  open: boolean;
  groups: ProductGroup[];
  products: Product[];
  onClose: () => void;
  onCreateGroup: (name: string, description?: string) => Promise<void>;
  onUpdateGroup: (groupId: string, name: string, description?: string) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<number>;
}

export function GroupManagerModal({
  open,
  groups,
  products,
  onClose,
  onCreateGroup,
  onUpdateGroup,
  onDeleteGroup,
}: GroupManagerModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [editingGroup, setEditingGroup] = useState<ProductGroup | null>(null);
  const [deletingGroup, setDeletingGroup] = useState<ProductGroup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setName('');
      setDescription('');
      setEditingGroup(null);
      setDeletingGroup(null);
      setError(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingGroup) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, deletingGroup, onClose]);

  if (!open) return null;

  const productCountByGroup = new Map<string, number>();
  for (const p of products) {
    if (p.groupId) {
      productCountByGroup.set(p.groupId, (productCountByGroup.get(p.groupId) ?? 0) + 1);
    }
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a group name.');
      return;
    }
    setBusy(true);
    try {
      if (editingGroup) {
        await onUpdateGroup(editingGroup.id, trimmed, description);
        setEditingGroup(null);
      } else {
        await onCreateGroup(trimmed, description);
      }
      setName('');
      setDescription('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save group.');
    } finally {
      setBusy(false);
    }
  };

  const handleStartEdit = (group: ProductGroup) => {
    setError(null);
    setEditingGroup(group);
    setName(group.name);
    setDescription(group.description ?? '');
  };

  const handleCancelEdit = () => {
    setError(null);
    setEditingGroup(null);
    setName('');
    setDescription('');
  };

  const handleConfirmDelete = async () => {
    if (!deletingGroup) return;
    setBusy(true);
    setError(null);
    try {
      await onDeleteGroup(deletingGroup.id);
      if (editingGroup?.id === deletingGroup.id) {
        handleCancelEdit();
      }
      setDeletingGroup(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete group.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 animate-ink-backdrop sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="group-manager-title"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-lg max-h-[88vh] bg-white rounded-t-2xl sm:rounded-xl border border-slate-200 flex flex-col animate-ink-sheet pb-safe"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
            <div>
              <h2 id="group-manager-title" className="text-base sm:text-lg font-semibold text-slate-900">
                Product groups
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Optional categories for browsing and filtering. Deleting a group keeps all products intact.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100"
              aria-label="Close group manager"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="px-5 py-4 border-b border-slate-200 bg-[#F8FAFC] space-y-3 shrink-0">
            {error && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. HP 206A Series, Canon, HR"
                maxLength={60}
                className="min-h-[42px] px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400"
              />
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional note"
                maxLength={120}
                className="min-h-[42px] px-3 bg-white border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              {editingGroup && (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  disabled={busy}
                  className="min-h-[38px] px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  Cancel edit
                </button>
              )}
              <button
                type="submit"
                disabled={busy}
                className="min-h-[38px] px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#0F2942] rounded-lg hover:bg-[#173A5C] disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                {editingGroup ? 'Save changes' : 'Add group'}
              </button>
            </div>
          </form>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {groups.length === 0 ? (
              <div className="px-5 py-10 text-center">
                <p className="text-sm font-medium text-slate-700">No groups yet</p>
                <p className="text-xs text-slate-500 mt-1">
                  Create a group above, then assign it to any product when editing.
                </p>
              </div>
            ) : (
              groups.map((group) => {
                const count = productCountByGroup.get(group.id) ?? 0;
                return (
                  <div
                    key={group.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{group.name}</p>
                      <p className="text-xs text-slate-500 mt-0.5 truncate">
                        {count} {count === 1 ? 'product' : 'products'}
                        {group.description ? ` · ${group.description}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(group)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 hover:text-[#0F2942] hover:bg-slate-100 rounded-lg"
                        aria-label={`Rename ${group.name}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingGroup(group)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg"
                        aria-label={`Delete ${group.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deletingGroup !== null}
        title="Delete group?"
        description={
          deletingGroup
            ? `Delete "${deletingGroup.name}"? Products assigned to this group will become ungrouped, and no stock or movement history will be lost.`
            : ''
        }
        confirmLabel="Delete group"
        tone="danger"
        busy={busy}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeletingGroup(null)}
      />
    </>
  );
}
