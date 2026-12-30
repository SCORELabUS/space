import DirectoryDialog from './organizations/DirectoryDialog';

export type CustomAlertType = 'success' | 'info' | 'warning' | 'danger';
const titles = {
  success: 'Success',
  info: 'Notice',
  warning: 'Attention needed',
  danger: 'Unable to complete action',
};
export default function CustomAlert({
  message,
  onClose,
  type = 'info',
}: {
  message: string;
  onClose: () => void;
  type?: CustomAlertType;
}) {
  return (
    <DirectoryDialog title={titles[type]} onClose={onClose}>
      <p role="alert" className="whitespace-pre-line">
        {message}
      </p>
      <button className="btn btn-primary justify-self-end cursor-pointer" onClick={onClose}>
        OK
      </button>
    </DirectoryDialog>
  );
}
