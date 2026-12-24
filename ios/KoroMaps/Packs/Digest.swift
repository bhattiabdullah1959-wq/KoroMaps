import CryptoKit
import Foundation

/// Streaming SHA-256 over a file, for pack checksums. Reads in 1 MiB chunks so a
/// few-hundred-megabyte tarball does not become a few hundred megabytes of RAM.
enum Digest {

    static func sha256Hex(of url: URL) throws -> String {
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }

        var hasher = SHA256()
        while let chunk = try handle.read(upToCount: 1 << 20), !chunk.isEmpty {
            hasher.update(data: chunk)
        }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }
}
