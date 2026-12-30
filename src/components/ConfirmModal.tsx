import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
}

export default function ConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  title = "확인",
  message,
  confirmText = "확인",
  cancelText = "취소"
}: ConfirmModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog || !isOpen) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isOpen]);
  if (!isOpen) return null;

  return (
    <dialog ref={ref} aria-labelledby="confirm-title" onCancel={onClose}
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}
      className="m-auto w-[calc(100%-32px)] max-w-[320px] rounded-3xl bg-transparent p-0 backdrop:bg-slate-900/40">
      {/* Modal Content */}
      <div className="relative bg-white/95 backdrop-blur-xl w-full max-w-[320px] rounded-[24px] p-6 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.2)] animate-in fade-in zoom-in-95 duration-200">
        <button 
          onClick={onClose}
          aria-label="닫기" className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 transition-colors p-1"
        >
          <X size={20} />
        </button>
        
        <h3 id="confirm-title" className="text-[17px] font-extrabold text-gray-800 mb-2 mt-1">{title}</h3>
        <p className="text-[14px] font-medium text-gray-600 leading-relaxed whitespace-pre-wrap mb-6">
          {message}
        </p>
        
        <div className="flex gap-2.5">
          <button 
            onClick={onClose}
            className="flex-1 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 text-[14px] font-bold rounded-xl transition-colors"
          >
            {cancelText}
          </button>
          <button 
            onClick={() => {
              onConfirm();
              onClose();
            }}
            className="flex-1 py-3 bg-teal-800 hover:bg-teal-900 text-white text-[14px] font-bold rounded-xl transition-colors"
          >
            {confirmText}
          </button>
        </div>
      </div>
    </dialog>
  );
}
