import React, { useState, useCallback, useEffect, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import { supabase } from '../lib/supabase';
import {
  Upload,
  Image as ImageIcon,
  File,
  Search,
  Trash2,
  Copy,
  Save,
  X,
  CheckCircle2,
  FolderOpen,
  AlertTriangle,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { optimizeImageForUpload } from '../lib/imageOptimizer';
import { computeFileSha256, findDuplicateMedia, scanMediaUsage } from '../lib/cmsStorage';

const BUCKETS = [
  'hero-images',
  'gallery-images',
  'destination-images',
  'trip-images',
  'package-images',
  'team-images',
  'blog-images',
  'website-assets',
  'logos',
  'videos',
  'documents',
];

const MEDIA_CATEGORIES = ['All', 'Hero', 'Experiences', 'Destinations', 'Packages', 'Gallery', 'Branding', 'General'];

interface MediaFile {
  id: string;
  file_name: string;
  bucket_name: string;
  public_url: string;
  width: number | null;
  height: number | null;
  file_size: number;
  mime_type: string;
  alt_text?: string | null;
  category?: string | null;
  storage_path?: string | null;
  created_at: string;
}

export function MediaLibrary() {
  const [files, setFiles] = useState<MediaFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBucket, setSelectedBucket] = useState<string>('website-assets');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [uploadingFiles, setUploadingFiles] = useState<{ file: File }[]>([]);
  const [selectedFile, setSelectedFile] = useState<MediaFile | null>(null);

  // Metadata editing states
  const [editName, setEditName] = useState('');
  const [editAlt, setEditAlt] = useState('');
  const [editCategory, setEditCategory] = useState('General');
  const [savingMeta, setSavingMeta] = useState(false);

  // Toast & delete confirmation modal states
  const [toast, setToast] = useState<{ type: 'success' | 'warning' | 'error'; message: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaFile | null>(null);
  const [deleteUsages, setDeleteUsages] = useState<string[]>([]);
  const [checkingUsage, setCheckingUsage] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [replacing, setReplacing] = useState(false);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const showToast = (type: 'success' | 'warning' | 'error', message: string) => {
    setToast({ type, message });
    window.setTimeout(() => setToast(null), 4500);
  };

  const fetchFiles = useCallback(async () => {
    setLoading(true);
    try {
      let query = supabase
        .from('media_files')
        .select('*')
        .eq('bucket_name', selectedBucket)
        .order('created_at', { ascending: false });

      if (searchQuery.trim()) {
        query = query.ilike('file_name', `%${searchQuery.trim()}%`);
      }
      if (selectedCategory !== 'All') {
        query = query.eq('category', selectedCategory);
      }

      const { data, error } = await query;
      if (error) throw error;
      setFiles(data || []);
    } catch (error) {
      console.error('Error fetching files:', error);
    } finally {
      setLoading(false);
    }
  }, [selectedBucket, selectedCategory, searchQuery]);

  useEffect(() => {
    fetchFiles();
  }, [fetchFiles]);

  useEffect(() => {
    if (selectedFile) {
      setEditName(selectedFile.file_name || '');
      setEditAlt(selectedFile.alt_text || '');
      setEditCategory(selectedFile.category || 'General');
    }
  }, [selectedFile]);

  const onDrop = useCallback(
    async (acceptedFiles: File[]) => {
      const newUploads = acceptedFiles.map((file) => ({ file }));
      setUploadingFiles((prev) => [...prev, ...newUploads]);

      for (const rawFile of acceptedFiles) {
        try {
          const file = await optimizeImageForUpload(rawFile);
          const hash = await computeFileSha256(file);
          const existing = await findDuplicateMedia(file.name, file.size, hash);

          if (existing) {
            showToast(
              'warning',
              `Skipped duplicate "${file.name}" — already available in ${existing.bucket_name}.`
            );
            setUploadingFiles((prev) => prev.filter((p) => p.file.name !== rawFile.name));
            continue;
          }

          const fileExt = file.name.split('.').pop() || 'webp';
          const filePath = `${Math.random().toString(36).substring(2, 12)}_${Date.now()}.${fileExt}`;

          const { error: uploadError } = await supabase.storage
            .from(selectedBucket)
            .upload(filePath, file, { upsert: false, contentType: file.type || undefined });
          if (uploadError) throw uploadError;

          const {
            data: { publicUrl },
          } = supabase.storage.from(selectedBucket).getPublicUrl(filePath);

          const basePayload = {
            file_name: file.name,
            bucket_name: selectedBucket,
            public_url: publicUrl,
            file_size: file.size,
            mime_type: file.type,
            alt_text: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
            category: selectedCategory !== 'All' ? selectedCategory : 'General',
          };

          const { error: dbError } = await supabase
            .from('media_files')
            .insert({ ...basePayload, sha256_hash: hash || null, storage_path: filePath });

          if (dbError) {
            // Fallback for older schema without sha256_hash / storage_path columns
            const { error: fallbackErr } = await supabase.from('media_files').insert(basePayload);
            if (fallbackErr) throw fallbackErr;
          }

          showToast('success', `Uploaded "${file.name}" cleanly.`);
          setUploadingFiles((prev) => prev.filter((p) => p.file.name !== rawFile.name));
          fetchFiles();
        } catch (error: any) {
          console.error('Error uploading file:', error);
          showToast('error', error?.message || `Failed to upload "${rawFile.name}".`);
          setUploadingFiles((prev) => prev.filter((p) => p.file.name !== rawFile.name));
        }
      }
    },
    [selectedBucket, selectedCategory, fetchFiles]
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({ onDrop } as any);

  const handleSaveMetadata = async () => {
    if (!selectedFile) return;
    setSavingMeta(true);
    try {
      const { data, error } = await supabase
        .from('media_files')
        .update({
          file_name: editName.trim() || selectedFile.file_name,
          alt_text: editAlt.trim(),
          category: editCategory,
        })
        .eq('id', selectedFile.id)
        .select('*')
        .single();

      if (error) throw error;
      if (data) setSelectedFile(data);
      showToast('success', 'Asset metadata updated.');
      fetchFiles();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to update metadata.');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleReplaceAsset = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedFile || !e.target.files || e.target.files.length === 0) return;
    const rawFile = e.target.files[0];
    setReplacing(true);
    try {
      const optimized = await optimizeImageForUpload(rawFile);
      const hash = await computeFileSha256(optimized);
      const fileExt = optimized.name.split('.').pop() || 'webp';
      const newStoragePath = `replaced_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${fileExt}`;

      const { error: upErr } = await supabase.storage
        .from(selectedFile.bucket_name)
        .upload(newStoragePath, optimized, {
          upsert: false,
          contentType: optimized.type || undefined,
        });
      if (upErr) throw upErr;

      const {
        data: { publicUrl },
      } = supabase.storage.from(selectedFile.bucket_name).getPublicUrl(newStoragePath);

      const updateBase: Record<string, any> = {
        file_name: optimized.name,
        public_url: publicUrl,
        file_size: optimized.size,
        mime_type: optimized.type,
      };

      const { data, error: updErr } = await supabase
        .from('media_files')
        .update({ ...updateBase, sha256_hash: hash || null, storage_path: newStoragePath })
        .eq('id', selectedFile.id)
        .select('*')
        .single();

      if (updErr) {
        const { data: fbData, error: fbErr } = await supabase
          .from('media_files')
          .update(updateBase)
          .eq('id', selectedFile.id)
          .select('*')
          .single();
        if (fbErr) throw fbErr;
        if (fbData) setSelectedFile(fbData);
      } else if (data) {
        setSelectedFile(data);
      }

      showToast('success', 'File replaced and media record updated.');
      fetchFiles();
    } catch (err: any) {
      showToast('error', err?.message || 'Failed to replace file.');
    } finally {
      setReplacing(false);
      e.target.value = '';
    }
  };

  const requestDelete = async (file: MediaFile) => {
    setDeleteTarget(file);
    setDeleteUsages([]);
    setCheckingUsage(true);
    try {
      const usages = await scanMediaUsage(file.public_url);
      setDeleteUsages(usages);
    } catch {
      setDeleteUsages([]);
    } finally {
      setCheckingUsage(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const storagePath =
        deleteTarget.storage_path || deleteTarget.public_url.split('/').pop() || '';
      if (storagePath) {
        await supabase.storage.from(deleteTarget.bucket_name).remove([storagePath]);
      }
      const { error } = await supabase.from('media_files').delete().eq('id', deleteTarget.id);
      if (error) throw error;

      if (selectedFile?.id === deleteTarget.id) {
        setSelectedFile(null);
      }
      setDeleteTarget(null);
      showToast('success', 'Media asset deleted.');
      fetchFiles();
    } catch (error: any) {
      console.error('Error deleting file:', error);
      showToast('error', error?.message || 'Failed to delete asset.');
    } finally {
      setDeleting(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    showToast('success', 'Asset URL copied to clipboard.');
  };

  return (
    <div className="h-full flex flex-col bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden m-3 sm:m-6 md:m-8 relative">
      {/* Inline Notification Toast */}
      {toast && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-xl border text-xs sm:text-sm font-semibold flex items-center gap-2.5 ${
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : toast.type === 'warning'
              ? 'bg-neutral-100 border-neutral-300 text-neutral-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toast.message}</span>
        </div>
      )}

      {/* Header */}
      <div className="p-4 sm:p-6 border-b border-gray-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Central Media Library</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5 sm:mt-1">
            Connected to Supabase Storage with duplicate detection, metadata editing & usage protection.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="px-3 py-2 border border-gray-300 rounded-lg text-xs sm:text-sm font-medium bg-white outline-none focus:ring-2 focus:ring-black"
          >
            {MEDIA_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                Category: {cat}
              </option>
            ))}
          </select>

          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder="Search files..."
              className="pl-9 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-black focus:border-transparent outline-none w-full"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Buckets Navigation */}
        <div className="w-full md:w-60 bg-gray-50 border-b md:border-b-0 md:border-r border-gray-200 p-3 sm:p-4 shrink-0 overflow-x-auto md:overflow-y-auto">
          <h3 className="text-[10px] sm:text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 sm:mb-4">
            Storage Buckets
          </h3>
          <div className="flex md:flex-col gap-1.5 min-w-max md:min-w-0">
            {BUCKETS.map((bucket) => (
              <button
                key={bucket}
                onClick={() => setSelectedBucket(bucket)}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors shrink-0 cursor-pointer ${
                  selectedBucket === bucket
                    ? 'bg-black text-white font-bold'
                    : 'text-gray-600 hover:bg-gray-100'
                }`}
              >
                <FolderOpen
                  className={`w-4 h-4 shrink-0 ${
                    selectedBucket === bucket ? 'text-white' : 'text-gray-400'
                  }`}
                />
                <span className="capitalize">{bucket.replace('-', ' ')}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 flex flex-col bg-gray-50/50 min-w-0">
          {/* Dropzone */}
          <div className="p-5 pb-0">
            <div
              {...getRootProps()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors ${
                isDragActive
                  ? 'border-black bg-neutral-100'
                  : 'border-gray-300 hover:border-black bg-white'
              }`}
            >
              <input {...getInputProps()} />
              <div className="w-11 h-11 bg-neutral-100 rounded-full flex items-center justify-center mx-auto mb-3">
                <Upload className="w-5 h-5 text-black" />
              </div>
              <p className="text-sm font-medium text-gray-900">
                Drag & drop your files here, or click to browse
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Automatically optimizes images & prevents duplicate uploads
              </p>
            </div>

            {uploadingFiles.length > 0 && (
              <div className="mt-4 space-y-2">
                {uploadingFiles.map((uf, i) => (
                  <div
                    key={i}
                    className="flex items-center gap-4 bg-white p-3 rounded-lg border border-gray-200 shadow-sm"
                  >
                    <ImageIcon className="w-5 h-5 text-gray-400" />
                    <span className="text-sm text-gray-700 flex-1 truncate">{uf.file.name}</span>
                    <div className="w-24 h-2 bg-gray-100 rounded-full overflow-hidden">
                      <div className="h-full bg-black animate-pulse w-full" />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Gallery */}
          <div className="flex-1 p-5 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center h-48">
                <div className="animate-spin w-8 h-8 border-4 border-black border-t-transparent rounded-full" />
              </div>
            ) : files.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-48 text-gray-400">
                <ImageIcon className="w-14 h-14 mb-3 opacity-20" />
                <p className="text-sm">No files found in {selectedBucket.replace('-', ' ')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 auto-rows-max">
                {files.map((file) => (
                  <div
                    key={file.id}
                    onClick={() => setSelectedFile(file)}
                    className={`group relative aspect-square bg-gray-100 rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${
                      selectedFile?.id === file.id
                        ? 'border-black ring-2 ring-black/25'
                        : 'border-transparent hover:border-gray-300'
                    }`}
                  >
                    {file.mime_type?.startsWith('image/') ? (
                      <img
                        src={file.public_url}
                        alt={file.alt_text || file.file_name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gray-50">
                        <File className="w-8 h-8 text-gray-400" />
                      </div>
                    )}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <p className="text-[11px] text-white font-medium truncate">{file.file_name}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Details & Metadata Panel */}
        <AnimatePresence>
          {selectedFile && (
            <motion.div
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: 340, opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              className="bg-white border-l border-gray-200 overflow-y-auto flex flex-col shrink-0"
            >
              <div className="p-4 border-b border-gray-200 flex items-center justify-between sticky top-0 bg-white z-10">
                <h3 className="font-bold text-gray-900">Asset Details</h3>
                <button
                  onClick={() => setSelectedFile(null)}
                  className="p-1 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>

              <div className="p-5 space-y-5">
                <div className="aspect-video bg-gray-100 rounded-lg overflow-hidden flex items-center justify-center border border-gray-200">
                  {selectedFile.mime_type?.startsWith('image/') ? (
                    <img
                      src={selectedFile.public_url}
                      alt={selectedFile.alt_text || selectedFile.file_name}
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <File className="w-12 h-12 text-gray-400" />
                  )}
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-[11px] font-bold text-gray-500 uppercase">File Name</label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1 w-full text-sm border border-gray-300 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Alt Text (SEO)</label>
                    <input
                      type="text"
                      value={editAlt}
                      onChange={(e) => setEditAlt(e.target.value)}
                      placeholder="Describe this image..."
                      className="mt-1 w-full text-sm border border-gray-300 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Category</label>
                    <select
                      value={editCategory}
                      onChange={(e) => setEditCategory(e.target.value)}
                      className="mt-1 w-full text-sm border border-gray-300 rounded-lg px-3 py-1.5 outline-none focus:ring-2 focus:ring-black"
                    >
                      {MEDIA_CATEGORIES.filter((c) => c !== 'All').map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveMetadata}
                    disabled={savingMeta}
                    className="w-full py-2 rounded-lg bg-black hover:bg-neutral-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {savingMeta ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    <span>Save Metadata</span>
                  </button>

                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-100 text-xs">
                    <div>
                      <span className="text-gray-400 font-semibold uppercase text-[10px]">Uploaded</span>
                      <p className="text-gray-900 font-medium">
                        {new Date(selectedFile.created_at).toLocaleDateString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-gray-400 font-semibold uppercase text-[10px]">Size</span>
                      <p className="text-gray-900 font-medium">
                        {(selectedFile.file_size / 1024).toFixed(1)} KB
                      </p>
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-500 uppercase">Public URL</label>
                    <div className="flex mt-1">
                      <input
                        type="text"
                        readOnly
                        value={selectedFile.public_url}
                        className="flex-1 text-xs border border-gray-300 rounded-l-lg px-2.5 py-2 bg-gray-50 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => copyToClipboard(selectedFile.public_url)}
                        className="px-3 bg-gray-100 border border-l-0 border-gray-300 rounded-r-lg hover:bg-gray-200 transition-colors cursor-pointer"
                      >
                        <Copy className="w-4 h-4 text-gray-600" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-gray-100 space-y-2">
                  <input
                    ref={replaceInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={handleReplaceAsset}
                  />
                  <button
                    type="button"
                    onClick={() => replaceInputRef.current?.click()}
                    disabled={replacing}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg transition-colors cursor-pointer"
                  >
                    {replacing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    <span>Replace File</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => requestDelete(selectedFile)}
                    className="w-full flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Delete File</span>
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Usage-Aware Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-gray-200 p-6 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-gray-900">Delete "{deleteTarget.file_name}"?</h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Checking if this asset is currently referenced anywhere on your live site...
                </p>
              </div>
            </div>

            {checkingUsage ? (
              <div className="py-4 flex items-center gap-2 text-xs text-gray-600">
                <Loader2 className="w-4 h-4 animate-spin text-black" />
                <span>Scanning pages, hero slides, packages & gallery...</span>
              </div>
            ) : deleteUsages.length > 0 ? (
              <div className="p-3.5 rounded-xl bg-neutral-100 border border-neutral-300 space-y-1.5">
                <p className="text-xs font-bold text-neutral-900">
                  Warning: This image is currently in use ({deleteUsages.length}):
                </p>
                <ul className="text-xs text-neutral-700 space-y-1 list-disc pl-4 max-h-32 overflow-y-auto">
                  {deleteUsages.map((u, idx) => (
                    <li key={idx}>{u}</li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                Verified safe: this file is not referenced by any active page or listing.
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={checkingUsage || deleting}
                className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {deleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deleteUsages.length > 0 ? 'Delete Anyway' : 'Delete Permanently'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

