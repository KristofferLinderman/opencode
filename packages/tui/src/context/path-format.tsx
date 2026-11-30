import { formatPath } from "../util/path-format"
import { useLocation } from "./location"
import { useTuiPaths } from "./runtime"
import { processDirectory } from "../util/process-directory"

export function usePathFormatter() {
  const paths = useTuiPaths()
  const location = useLocation()
  return {
    path: () => location.current?.directory || processDirectory(),
    format: (input?: string) =>
      formatPath(input, { base: location.current?.directory || processDirectory(), home: paths.home }),
  }
}
