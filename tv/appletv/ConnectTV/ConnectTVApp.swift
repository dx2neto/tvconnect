import SwiftUI

@main
struct ConnectTVApp: App {
    @StateObject private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(model)
                .preferredColorScheme(.dark)
        }
    }
}

enum Theme {
    static let bg = Color(red: 5 / 255, green: 11 / 255, blue: 31 / 255)
    static let brand = Color(red: 2 / 255, green: 37 / 255, blue: 124 / 255)
    static let pink = Color(red: 236 / 255, green: 38 / 255, blue: 143 / 255)
    static let card = Color(red: 12 / 255, green: 23 / 255, blue: 54 / 255)
    static let background = LinearGradient(colors: [bg, brand], startPoint: .top, endPoint: .bottom)
}

struct RootView: View {
    @EnvironmentObject var model: AppModel

    var body: some View {
        ZStack {
            Theme.background.ignoresSafeArea()
            switch model.phase {
            case .loading:
                VStack(spacing: 48) {
                    Image("Logo").resizable().scaledToFit().frame(width: 520)
                    ProgressView()
                }
            case .login:
                LoginView()
            case .home:
                HomeView()
            }
        }
        .task { await model.start() }
    }
}
