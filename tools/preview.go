// Run with "go run tools/preview.go" to preview the site locally.
package main

import (
	"flag"
	"fmt"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"runtime"
	"strings"
)

func main() {
	port := flag.Uint("port", 8000, "local preview port")
	flag.Parse()
	// Some system MIME tables identify both WOFF formats as font/woff.
	if err := mime.AddExtensionType(".woff2", "font/woff2"); err != nil {
		log.Fatal(err)
	}
	_, source, _, ok := runtime.Caller(0)
	if !ok {
		log.Fatal("cannot locate the website directory")
	}
	root := http.Dir(filepath.Dir(filepath.Dir(source)))
	files := http.FileServer(root)
	serve := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// The site links directly to index.html. Keep that URL when previewing.
		if strings.HasSuffix(r.URL.Path, "/index.html") {
			file, err := root.Open(r.URL.Path)
			if err == nil {
				defer file.Close()
				if info, err := file.Stat(); err == nil && info.Mode().IsRegular() {
					http.ServeContent(w, r, info.Name(), info.ModTime(), file)
					return
				}
			}
			http.NotFound(w, r)
			return
		}
		files.ServeHTTP(w, r)
	})
	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("Preview at http://%s/", addr)
	log.Fatal(http.ListenAndServe(addr, serve))
}
