import { redirect } from "next/navigation";

/** The hand-labelling desk was a build-time tool. Its results are published on the validation page. */
export default function Label() {
  redirect("/validation");
}
