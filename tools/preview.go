// Run with "go run tools/preview.go" to preview the site locally.
package main

import (
	"bytes"
	"compress/gzip"
	"flag"
	"fmt"
	"io"
	"log"
	"mime"
	"net/http"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
)

// Prefer gzip when the client accepts both representations equally.
func textEncoding(header http.Header) string {
	quality := make(map[string]float64)
	for _, value := range strings.Split(strings.Join(header.Values("Accept-Encoding"), ","), ",") {
		coding, params, err := mime.ParseMediaType(value)
		if err != nil {
			continue
		}
		q := 1.0
		if weight, ok := params["q"]; ok {
			q, err = strconv.ParseFloat(weight, 64)
			if err != nil || !(q >= 0 && q <= 1) {
				continue
			}
		}
		quality[coding] = q
	}
	wildcard, hasWildcard := quality["*"]
	gzipQuality, explicit := quality["gzip"]
	if !explicit {
		gzipQuality = wildcard
	}
	identity, hasIdentity := quality["identity"]
	if gzipQuality > 0 && (!hasIdentity || gzipQuality >= identity) {
		return "gzip"
	}
	if (hasIdentity && identity > 0) || (!hasIdentity && (!hasWildcard || wildcard > 0)) {
		return "identity"
	}
	return ""
}

// ServeContent computes byte ranges and Content-Length from the compressed bytes.
// Its own error responses are plain text.
type gzipResponse struct{ http.ResponseWriter }

func (w gzipResponse) WriteHeader(status int) {
	if status == http.StatusOK || status == http.StatusPartialContent {
		w.Header().Set("Content-Encoding", "gzip")
	}
	w.ResponseWriter.WriteHeader(status)
}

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
		name := r.URL.Path
		if strings.HasSuffix(name, "/") {
			name += "index.html"
		}
		ext := filepath.Ext(name)
		if ext == ".html" || ext == ".css" || ext == ".js" {
			file, err := root.Open(name)
			if err == nil {
				defer file.Close()
				if info, err := file.Stat(); err == nil && info.Mode().IsRegular() {
					w.Header().Add("Vary", "Accept-Encoding")
					switch textEncoding(r.Header) {
					case "gzip":
						var compressed bytes.Buffer
						encoder := gzip.NewWriter(&compressed)
						_, err := io.Copy(encoder, file)
						closeErr := encoder.Close()
						if err != nil || closeErr != nil {
							http.Error(w, "Cannot read page", http.StatusInternalServerError)
							return
						}
						http.ServeContent(gzipResponse{w}, r, info.Name(), info.ModTime(), bytes.NewReader(compressed.Bytes()))
					case "identity":
						http.ServeContent(w, r, info.Name(), info.ModTime(), file)
					default:
						w.WriteHeader(http.StatusNotAcceptable)
					}
					return
				}
			}
			// Keep explicit index.html URLs (FileServer redirects them to ./).
			if strings.HasSuffix(r.URL.Path, "/index.html") {
				http.NotFound(w, r)
				return
			}
		}
		files.ServeHTTP(w, r)
	})
	addr := fmt.Sprintf("127.0.0.1:%d", *port)
	log.Printf("Preview at http://%s/", addr)
	log.Fatal(http.ListenAndServe(addr, serve))
}
