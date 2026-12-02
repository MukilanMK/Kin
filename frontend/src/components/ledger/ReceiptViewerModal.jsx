import React, { useEffect, useState } from 'react';
import api from '../../api';
import { Modal, Skeleton, FormMessage } from '../ui/index.js';

const ReceiptViewerModal = ({ receipt, onClose }) => {
  const [blobUrl, setBlobUrl] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!receipt?._id) return;
    let url = '';
    api.get(`/uploads/${receipt._id}`, { responseType: 'blob' })
      .then((res) => {
        url = URL.createObjectURL(res.data);
        setBlobUrl(url);
      })
      .catch(() => setError('Could not load receipt file.'));

    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [receipt?._id]);

  return (
    <Modal title={receipt?.originalName || 'Receipt'} onClose={onClose} size="lg">
      {error ? (
        <FormMessage kind="error">{error}</FormMessage>
      ) : !blobUrl ? (
        <Skeleton className="h-64 w-full" />
      ) : receipt?.mimeType === 'application/pdf' ? (
        <iframe
          src={blobUrl}
          title={receipt.originalName}
          className="w-full h-[65vh] rounded-[8px] border border-[var(--border)]"
        />
      ) : (
        <img
          src={blobUrl}
          alt={receipt.originalName}
          className="max-h-[65vh] w-auto mx-auto rounded-[8px] border border-[var(--border)]"
        />
      )}
    </Modal>
  );
};

export default ReceiptViewerModal;
