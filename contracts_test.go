package contracts

import (
	"io/fs"
	"os"
	"testing"
)

// An embedded folder leaves out files that start with "." or "_".
func TestFilesHasEveryFile(t *testing.T) {
	for _, folder := range []string{"events", "openapi"} {
		n := 0
		err := fs.WalkDir(os.DirFS("."), folder, func(path string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return err
			}
			n++
			_, err = Files.ReadFile(path)
			return err
		})
		if err != nil || n == 0 {
			t.Errorf("%s: %d files, %v", folder, n, err)
		}
	}
}
