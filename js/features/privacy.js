// Opens the Privacy window. Its words are in js/components/privacy-text.js.
import { popup } from "../components/dialog.js";
import { toast } from "../components/toast.js";
import { picturesPart } from "../core/parts.js";

export const showPrivacy = () => picturesPart().then((part) => popup("Privacy", part.privacyHtml()), () => toast("Privacy couldn’t load. Check your connection and try again."));
