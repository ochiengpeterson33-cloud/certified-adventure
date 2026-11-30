import React, { useState, useCallback, useEffect } from 'react';
import { useDropzone } from 'react-dropzone';
import {
  X,
  Search,
  Upload,
  Image as ImageIcon,
  Check,
  Loader2,
  FolderOpen,
  AlertCircle,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { optimizeImageForUpload } from '../lib/imageOptimizer';
import { computeFileSha256, findDuplicateMedia } from '../lib/cmsStorage';

const BUCKETS = [
  'website-assets',
  'hero-images',
  'gallery-images',
  'destination-images',
  'trip-images',
  'package-images',
  'logos',
  'videos',
];

interface MediaItem {
  id: string;
  file_name: string;
  bucket_name: string;
  public_url: string;
  alt_text?: string | null;
  category?: string | null;
  mime_type?: string | null;
}

interface MediaPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (url: string, altText?: string) => void;
  defaultBucket?: string;
  title?: string;
}

export const MediaPickerModal: React.FC<MediaPickerModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  defaultBucket = 'website-assets',
  title = 'Select Media Asset',
}) => {
  const [selectedBucket, setSelectedBucket] = useState(defaultBucket);
  const [searchQuery, setSearchQuery] = useState('');
  const [files, setFiles] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadFiles = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    try {
      let query = supabase
        .from('media_files')
        .select('id, file_name, bucket_name, public_url, alt_text, category, mime_type')
        .eq('bucket_name', selectedBucket)
        .order('created_at', { ascending: false });

      if (searchQuery.trim()) {
        query = query.ilike('file_name', `%${searchQuery.trim()}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      setFiles(data || []);
    } catch (err) {
      console.error('Error loading media picker files:', err);
    } finally {
      setLoading(false);
    }
  }, [isOpen, selectedBucket, searchQuery]);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      if (acceptedFiles.length === 0) return;
      setUploading(true);
      setNotice(null);
      try {
        const rawFile = acceptedFiles[0];
        const optimized = await optimizeImageForUpload(rawFile);
        const hash = await computeFileSha256(optimized);

        const existing = await findDuplicateMedia(optimized.name, optimized.size, hash);
        if (existing) {
          setNotice(`Duplicate image avoided — reusing existing "${existing.file_name}".`);
          onSelect(existing.public_url, existing.file_name);
          onClose();
          return;
        }

        const fileExt = optimized.name.split('.').pop() || 'webp';
        const storagePath = `cms_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from(selectedBucket)
          .upload(storagePath, optimized, {
            upsert: false,
            contentType: optimized.type || undefined,
          });
        if (uploadError) throw uploadError;

        const {
          data: { publicUrl },
        } = supabase.storage.from(selectedBucket).getPublicUrl(storagePath);

        // Save metadata (gracefully handle older media_files schema without sha256_hash)
        const baseRecord: Record<string, any> = {
          file_name: optimized.name,
          bucket_name: selectedBucket,
          public_url: publicUrl,
          file_size: optimized.size,
          mime_type: optimized.type,
          category: selectedBucket,
        };

        const { error: insertErr } = await supabase
          .from('media_files')
          .insert({ ...baseRecord, sha256_hash: hash || null, storage_path: storagePath });

        if (insertErr) {
          await supabase.from('media_files').insert(baseRecord);
        }

        onSelect(publicUrl, optimized.name.replace(/\.[^.]+$/, ''));
        onClose();
      } catch (err: any) {
        console.error('Upload error:', err);
        setNotice(err?.message || 'Upload failed. Please try again.');
      } finally {
        setUploading(false);
      }
    },
    [selectedBucket, onSelect, onClose]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'image/*': [] },
    maxFiles: 1,
  } as any);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[88vh] bg-white rounded-2xl shadow-2xl border border-gray-200 flex flex-col overflow-hidden text-slate-900"
      >
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-lg text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500">
              Pick an existing asset or upload a new image (duplicates are automatically skipped).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Media Picker"
            className="w-9 h-9 rounded-lg bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 py-3 bg-gray-50 border-b border-gray-200 flex flex-wrap items-center gap-2 justify-between">
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-1 sm:pb-0">
            {BUCKETS.map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setSelectedBucket(b)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold capitalize whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
                  selectedBucket === b
                    ? 'bg-black text-white'
                    : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-100'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{b.replace('-', ' ')}</span>
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search images..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:ring-2 focus:ring-black"
            />
          </div>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {notice && (
            <div className="p-3 rounded-xl bg-neutral-100 border border-neutral-300 text-neutral-900 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{notice}</span>
            </div>
          )}

          <div
            {...getRootProps()}
            className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors ${
              isDragActive
                ? 'border-black bg-neutral-100'
                : 'border-gray-300 hover:border-black bg-gray-50/70'
            }`}
          >
            <input {...getInputProps()} />
            {uploading ? (
              <div className="flex items-center justify-center gap-2 text-sm text-black font-semibold">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Optimizing & uploading...</span>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-2.5 text-xs sm:text-sm text-gray-600">
                <Upload className="w-4 h-4 text-black" />
                <span>Drag & drop an image here, or click to upload into {selectedBucket}</span>
              </div>
            )}
          </div>

          {loading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="w-7 h-7 animate-spin text-black" />
            </div>
          ) : files.length === 0 ? (
            <div className="py-12 text-center text-gray-400">
              <ImageIcon className="w-10 h-10 mx-auto mb-2 opacity-30" />
              <p className="text-sm">No media files in {selectedBucket.replace('-', ' ')} yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {files.map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => {
                    onSelect(file.public_url, file.alt_text || file.file_name);
                    onClose();
                  }}
                  className="group relative aspect-square rounded-xl overflow-hidden border border-gray-200 hover:border-black bg-gray-100 text-left cursor-pointer"
                >
                  <img
                    src={file.public_url}
                    alt={file.alt_text || file.file_name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                    <p className="text-[11px] font-medium text-white truncate">{file.file_name}</p>
                  </div>
                  <div className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity shadow">
                    <Check className="w-4 h-4" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
