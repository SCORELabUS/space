import DirectoryDialog from './organizations/DirectoryDialog';

interface CustomConfirmProps {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  type?: 'info' | 'warning' | 'danger';
  title?: string;
  action?: string;
}

export default function CustomConfirm({
  message,
  onConfirm,
  onCancel,
  type = 'info',
  title = 'Confirm action',
  action = 'Confirm',
}: CustomConfirmProps) {
  return (
    <DirectoryDialog title={title} onClose={onCancel}>
      <p className="whitespace-pre-line">{message}</p>
      <div className="flex justify-end gap-2">
        <button className="btn btn-secondary cursor-pointer" onClick={onCancel}>
          Cancel
        </button>
        <button
          className={`btn btn-primary cursor-pointer ${type === 'danger' ? 'bg-[var(--red)]' : ''}`}
          onClick={onConfirm}
        >
          {action}
        </button>
      </div>
    </DirectoryDialog>
  );
}
