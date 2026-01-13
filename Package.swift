// swift-tools-version:5.3

import Foundation
import PackageDescription

var sources = ["src/parser.c"]
if FileManager.default.fileExists(atPath: "src/scanner.c") {
    sources.append("src/scanner.c")
}

let package = Package(
    name: "TreeSitterJsonpath",
    products: [
        .library(name: "TreeSitterJsonpath", targets: ["TreeSitterJsonpath"]),
    ],
    dependencies: [
        .package(name: "SwiftTreeSitter", url: "https://github.com/tree-sitter/swift-tree-sitter", from: "0.9.0"),
    ],
    targets: [
        .target(
            name: "TreeSitterJsonpath",
            dependencies: [],
            path: ".",
            sources: sources,
            resources: [
                .copy("queries")
            ],
            publicHeadersPath: "bindings/swift",
            cSettings: [.headerSearchPath("src")]
        ),
        .testTarget(
            name: "TreeSitterJsonpathTests",
            dependencies: [
                "SwiftTreeSitter",
                "TreeSitterJsonpath",
            ],
            path: "bindings/swift/TreeSitterJsonpathTests"
        )
    ],
    cLanguageStandard: .c11
)
