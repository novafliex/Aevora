import { invoke, SeelenCommand, SeelenEvent, subscribe } from "@seelen-ui/lib";
import { FolderType } from "@seelen-ui/lib/types";
import { lazyRune } from "libs/ui/svelte/utils";
import { uniqueFolderItems } from "./knownFolderItems.ts";

const desktop = lazyRune(() => invoke(SeelenCommand.GetUserFolderContent, { folderType: FolderType.Desktop }));
const downloads = lazyRune(() => invoke(SeelenCommand.GetUserFolderContent, { folderType: FolderType.Downloads }));
const documents = lazyRune(() => invoke(SeelenCommand.GetUserFolderContent, { folderType: FolderType.Documents }));
const music = lazyRune(() => invoke(SeelenCommand.GetUserFolderContent, { folderType: FolderType.Music }));
const pictures = lazyRune(() => invoke(SeelenCommand.GetUserFolderContent, { folderType: FolderType.Pictures }));
const videos = lazyRune(() => invoke(SeelenCommand.GetUserFolderContent, { folderType: FolderType.Videos }));

const folderRevisions = new Map<FolderType, number>();
const subscriptionReady = subscribe(SeelenEvent.UserFolderChanged, ({ payload: { ofFolder, content } }) => {
  folderRevisions.set(ofFolder, (folderRevisions.get(ofFolder) ?? 0) + 1);
  switch (ofFolder) {
    case FolderType.Desktop:
      desktop.value = content;
      break;
    case FolderType.Downloads:
      downloads.value = content;
      break;
    case FolderType.Documents:
      documents.value = content;
      break;
    case FolderType.Music:
      music.value = content;
      break;
    case FolderType.Pictures:
      pictures.value = content;
      break;
    case FolderType.Videos:
      videos.value = content;
      break;
  }
});

await Promise.all([
  desktop.init(),
  downloads.init(),
  documents.init(),
  music.init(),
  pictures.init(),
  videos.init(),
]);

// Do not block launcher startup on a websocket acknowledgement. Once it
// arrives, retry currently empty folders in case initial indexing completed
// before the server subscribed this WebView.
void subscriptionReady.then(async () => {
  const entries = [
    [FolderType.Desktop, desktop], [FolderType.Downloads, downloads],
    [FolderType.Documents, documents], [FolderType.Music, music],
    [FolderType.Pictures, pictures], [FolderType.Videos, videos],
  ] as const;
  await Promise.all(entries.filter(([, signal]) => signal.value.length === 0).map(async ([folderType, signal]) => {
    const revision = folderRevisions.get(folderType) ?? 0;
    const content = await invoke(SeelenCommand.GetUserFolderContent, { folderType });
    if (revision === (folderRevisions.get(folderType) ?? 0) && signal.value.length === 0) signal.value = content;
  }));
}).catch(console.error);

const _foldersAsStartMenuItems = $derived(uniqueFolderItems([
  desktop.value, downloads.value, documents.value, music.value, pictures.value, videos.value,
]));

export const foldersAsStartMenuItems = {
  get value() {
    return _foldersAsStartMenuItems;
  },
};
