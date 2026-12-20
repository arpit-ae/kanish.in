import Inbox from "../inbox";
// Isolated device-only sandbox. No Drive connection or protected APIs.
export default function Demo() {
  return <Inbox sandbox />;
}
