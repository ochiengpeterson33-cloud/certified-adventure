import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CmsPage,
  CmsPageRevision,
  DEFAULT_GLOBAL_SETTINGS,
  GlobalSiteSettings,
  PageContentDocument,
} from '../types/cmsBuilder';
import {
  createCmsPage,
  deleteCmsPage,
  duplicateCmsPage,
  fetchAdminGlobalSettings,
  fetchAllCmsPagesAdmin,
  fetchPageRevisions,
  fetchPublishedCmsPages,
  fetchPublishedGlobalSettings,
  publishCmsPage,
  saveGlobalSettings,
  savePageDraft,
  setHomepageCmsPage,
  updateCmsPageMeta,
} from '../lib/cmsStorage';

const CMS_STALE = 1000 * 60 * 10;

export function usePublishedCmsPages() {
  return useQuery<CmsPage[]>({
    queryKey: ['cms-published-pages'],
    queryFn: fetchPublishedCmsPages,
    staleTime: CMS_STALE,
    refetchOnWindowFocus: false,
  });
}

export function usePublishedHomepage() {
  const query = usePublishedCmsPages();
  const pages = query.data || [];
  const homepage =
    pages.find((p) => p.is_homepage) ||
    pages.find((p) => p.slug === 'home') ||
    pages[0] ||
    null;

  return {
    ...query,
    homepage,
  };
}

export function usePublishedPageBySlug(slug?: string) {
  const query = usePublishedCmsPages();
  const cleanSlug = (slug || '').replace(/^\/+/, '').toLowerCase();
  const page =
    (query.data || []).find((p) => p.slug.toLowerCase() === cleanSlug) || null;

  return {
    ...query,
    page,
  };
}

export function useAdminCmsPages() {
  return useQuery<{ pages: CmsPage[]; usingDedicatedTables: boolean }>({
    queryKey: ['cms-admin-pages'],
    queryFn: fetchAllCmsPagesAdmin,
    staleTime: 1000 * 30,
    refetchOnWindowFocus: false,
  });
}

export function usePageRevisions(pageId?: string) {
  return useQuery<CmsPageRevision[]>({
    queryKey: ['cms-page-revisions', pageId],
    queryFn: () => (pageId ? fetchPageRevisions(pageId) : Promise.resolve([])),
    enabled: Boolean(pageId),
    staleTime: 1000 * 15,
  });
}

export function usePublishedGlobalSettings() {
  return useQuery<GlobalSiteSettings>({
    queryKey: ['cms-global-settings-published'],
    queryFn: fetchPublishedGlobalSettings,
    staleTime: CMS_STALE,
    placeholderData: DEFAULT_GLOBAL_SETTINGS,
    refetchOnWindowFocus: false,
  });
}

export function useAdminGlobalSettings() {
  return useQuery({
    queryKey: ['cms-global-settings-admin'],
    queryFn: fetchAdminGlobalSettings,
    staleTime: 1000 * 30,
  });
}

export function useCmsBuilderMutations() {
  const queryClient = useQueryClient();

  const invalidateAllCms = async (pageId?: string) => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['cms-admin-pages'] }),
      queryClient.invalidateQueries({ queryKey: ['cms-published-pages'] }),
      queryClient.invalidateQueries({ queryKey: ['homepage-layout'] }),
      queryClient.invalidateQueries({ queryKey: ['why-choose-us'] }),
      queryClient.invalidateQueries({ queryKey: ['cms-global-settings-published'] }),
      queryClient.invalidateQueries({ queryKey: ['cms-global-settings-admin'] }),
      pageId
        ? queryClient.invalidateQueries({ queryKey: ['cms-page-revisions', pageId] })
        : Promise.resolve(),
    ]);
  };

  const saveDraftMutation = useMutation({
    mutationFn: ({
      page,
      draftContent,
      metaUpdates,
      note,
    }: {
      page: CmsPage;
      draftContent: PageContentDocument;
      metaUpdates?: Partial<Pick<CmsPage, 'title' | 'slug' | 'seo_title' | 'seo_description' | 'seo_image' | 'status'>>;
      note?: string;
    }) => savePageDraft(page, draftContent, metaUpdates, note),
    onSuccess: (updated) => {
      void invalidateAllCms(updated.id);
    },
  });

  const publishMutation = useMutation({
    mutationFn: ({
      page,
      content,
      metaUpdates,
      note,
    }: {
      page: CmsPage;
      content: PageContentDocument;
      metaUpdates?: Partial<Pick<CmsPage, 'title' | 'slug' | 'seo_title' | 'seo_description' | 'seo_image'>>;
      note?: string;
    }) => publishCmsPage(page, content, metaUpdates, note),
    onSuccess: (updated) => {
      void invalidateAllCms(updated.id);
    },
  });

  const createPageMutation = useMutation({
    mutationFn: createCmsPage,
    onSuccess: () => void invalidateAllCms(),
  });

  const duplicatePageMutation = useMutation({
    mutationFn: duplicateCmsPage,
    onSuccess: () => void invalidateAllCms(),
  });

  const updateMetaMutation = useMutation({
    mutationFn: ({
      page,
      updates,
    }: {
      page: CmsPage;
      updates: Partial<Pick<CmsPage, 'title' | 'slug' | 'status' | 'seo_title' | 'seo_description' | 'seo_image'>>;
    }) => updateCmsPageMeta(page, updates),
    onSuccess: (updated) => void invalidateAllCms(updated.id),
  });

  const setHomepageMutation = useMutation({
    mutationFn: setHomepageCmsPage,
    onSuccess: () => void invalidateAllCms(),
  });

  const deletePageMutation = useMutation({
    mutationFn: deleteCmsPage,
    onSuccess: () => void invalidateAllCms(),
  });

  const saveGlobalMutation = useMutation({
    mutationFn: ({ settings, publishNow }: { settings: GlobalSiteSettings; publishNow: boolean }) =>
      saveGlobalSettings(settings, publishNow),
    onSuccess: () => void invalidateAllCms(),
  });

  return {
    saveDraftMutation,
    publishMutation,
    createPageMutation,
    duplicatePageMutation,
    updateMetaMutation,
    setHomepageMutation,
    deletePageMutation,
    saveGlobalMutation,
  };
}
