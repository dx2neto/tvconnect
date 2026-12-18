import SwiftUI
import AVFoundation

/// Player em tela cheia. Controle: deslizar para cima/baixo troca de canal,
/// Play/Pause pausa, clique mostra as informacoes (ou tenta de novo apos erro), Menu volta.
struct PlayerScreen: View {
    @EnvironmentObject var model: AppModel
    @Environment(\.dismiss) private var dismiss
    @StateObject private var ctl = PlayerController()
    @FocusState private var focused: Bool
    let start: Channel

    var body: some View {
        ZStack(alignment: .bottomLeading) {
            Color.black.ignoresSafeArea()
            PlayerLayer(player: ctl.player).ignoresSafeArea()
            if ctl.loading && ctl.failure == nil {
                ProgressView()
                    .scaleEffect(1.6)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            if let f = ctl.failure {
                VStack(spacing: 20) {
                    Text(f).font(.title3)
                    Text("Clique no controle para tentar de novo ou deslize para trocar de canal")
                        .foregroundStyle(.secondary)
                }
                .padding(40)
                .background(Color.black.opacity(0.75), in: RoundedRectangle(cornerRadius: 20))
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            if ctl.showInfo, let c = ctl.current {
                InfoBar(channel: c, paused: ctl.paused).transition(.opacity)
            }
        }
        .animation(.easeInOut(duration: 0.25), value: ctl.showInfo)
        .focusable()
        .focusEffectDisabled()
        .focused($focused)
        .onAppear {
            focused = true
            ctl.attach(model: model, start: start)
        }
        .onDisappear { ctl.stop() }
        .onMoveCommand { dir in
            switch dir {
            case .up: ctl.step(1)
            case .down: ctl.step(-1)
            default: ctl.flashInfo()
            }
        }
        .onPlayPauseCommand { ctl.togglePause() }
        .onTapGesture {
            if ctl.failure != nil { ctl.retry() } else { ctl.flashInfo() }
        }
        .onExitCommand { dismiss() }
    }
}

struct InfoBar: View {
    let channel: Channel
    let paused: Bool

    var body: some View {
        HStack(spacing: 30) {
            AsyncImage(url: channel.logo) { img in
                img.resizable().scaledToFit()
            } placeholder: {
                Color.clear
            }
            .frame(width: 160, height: 90)
            VStack(alignment: .leading, spacing: 8) {
                Text(channel.label).font(.title2).bold()
                Text(paused ? "Pausado" : "Ao vivo · deslize ▲▼ para trocar de canal")
                    .foregroundStyle(.secondary)
            }
            Spacer()
        }
        .padding(.horizontal, 90)
        .padding(.top, 80)
        .padding(.bottom, 60)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(LinearGradient(colors: [.clear, .black.opacity(0.85)], startPoint: .top, endPoint: .bottom))
    }
}

struct PlayerLayer: UIViewRepresentable {
    let player: AVPlayer

    final class LayerView: UIView {
        override class var layerClass: AnyClass { AVPlayerLayer.self }
        var playerLayer: AVPlayerLayer { layer as! AVPlayerLayer }
    }

    func makeUIView(context: Context) -> LayerView {
        let v = LayerView()
        v.backgroundColor = .black
        v.playerLayer.videoGravity = .resizeAspect
        v.playerLayer.player = player
        return v
    }

    func updateUIView(_ v: LayerView, context: Context) {
        v.playerLayer.player = player
    }
}

@MainActor
final class PlayerController: ObservableObject {
    let player = AVPlayer()
    @Published private(set) var current: Channel?
    @Published private(set) var loading = true
    @Published private(set) var failure: String?
    @Published private(set) var showInfo = true
    @Published private(set) var paused = false

    private weak var model: AppModel?
    private var list: [Channel] = []
    private var index = 0
    private var retried = false
    private var playerObserver: NSKeyValueObservation?
    private var itemObserver: NSKeyValueObservation?
    private var failObserver: NSObjectProtocol?
    private var hideTask: Task<Void, Never>?
    private var loadTask: Task<Void, Never>?

    func attach(model: AppModel, start: Channel) {
        guard self.model == nil else { return }
        self.model = model
        list = model.channels.isEmpty ? [start] : model.channels
        index = list.firstIndex(of: start) ?? 0
        playerObserver = player.observe(\.timeControlStatus, options: [.new]) { [weak self] p, _ in
            let status = p.timeControlStatus
            Task { @MainActor in self?.statusChanged(status) }
        }
        load()
    }

    func step(_ delta: Int) {
        guard !list.isEmpty else { return }
        index = (index + delta + list.count) % list.count
        retried = false
        load()
    }

    func retry() {
        retried = false
        load(forceToken: true)
    }

    func togglePause() {
        if paused {
            player.play()
            paused = false
        } else {
            player.pause()
            paused = true
        }
        flashInfo()
    }

    func flashInfo() {
        showInfo = true
        hideTask?.cancel()
        hideTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            guard let self, !Task.isCancelled, !self.paused else { return }
            self.showInfo = false
        }
    }

    func stop() {
        loadTask?.cancel()
        hideTask?.cancel()
        player.pause()
        player.replaceCurrentItem(with: nil)
        playerObserver = nil
        itemObserver = nil
        if let o = failObserver { NotificationCenter.default.removeObserver(o) }
        failObserver = nil
    }

    private func load(forceToken: Bool = false) {
        loadTask?.cancel()
        let c = list[index]
        current = c
        loading = true
        failure = nil
        paused = false
        flashInfo()
        player.pause()
        loadTask = Task { [weak self] in
            guard let self, let model = self.model else { return }
            do {
                let t = try await model.validToken(force: forceToken)
                guard !Task.isCancelled, self.current == c, let url = ConnectAPI.streamURL(c, token: t) else { return }
                self.play(url)
            } catch {
                switch error {
                case APIError.invalidLogin, APIError.noSession:
                    model.signOut()   // senha trocada: volta para o login
                default:
                    self.loading = false
                    self.failure = AppModel.message(error)
                }
            }
        }
    }

    private func play(_ url: URL) {
        let item = AVPlayerItem(url: url)
        itemObserver = item.observe(\.status, options: [.new]) { [weak self] it, _ in
            let failed = it.status == .failed
            if failed { Task { @MainActor in self?.itemFailed() } }
        }
        if let o = failObserver { NotificationCenter.default.removeObserver(o) }
        failObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemFailedToPlayToEndTime, object: item, queue: .main
        ) { [weak self] _ in
            Task { @MainActor in self?.itemFailed() }
        }
        player.replaceCurrentItem(with: item)
        player.play()
    }

    /// Falha costuma ser token vencido (5h): tenta uma vez com token novo antes de mostrar erro.
    private func itemFailed() {
        if !retried {
            retried = true
            load(forceToken: true)
            return
        }
        loading = false
        failure = "Não foi possível abrir este canal agora."
    }

    private func statusChanged(_ status: AVPlayer.TimeControlStatus) {
        switch status {
        case .playing:
            loading = false
            failure = nil
            retried = false
        case .waitingToPlayAtSpecifiedRate:
            loading = true
        default:
            break
        }
    }
}
